use crate::git_ops::query_profile_remote_head;
use crate::models::{
    BuildSchedule, BuildTrigger, BuildTriggerKind, EnqueueBuildRequest, ScheduleRuntimeState,
};
use crate::queue_dispatcher::enqueue_builds;
use crate::schedule_triggers::{
    detect_new_commits, evaluate_schedule, validate_schedule, ScheduleCheck,
};
use crate::{storage, vault};
use chrono::{Local, Utc};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use uuid::Uuid;

const TICK_INTERVAL: Duration = Duration::from_secs(20);
const STARTUP_DELAY: Duration = Duration::from_secs(10);

pub struct BuildSchedulerState {
    data_dir: PathBuf,
    schedules: Mutex<Vec<BuildSchedule>>,
}

impl BuildSchedulerState {
    pub fn load(data_dir: PathBuf) -> Self {
        let schedules = storage::load_schedules(&data_dir).unwrap_or_default();
        Self {
            data_dir,
            schedules: Mutex::new(schedules),
        }
    }
}

struct ScheduleFiring {
    trigger: BuildTrigger,
    profile_ids: Vec<String>,
}

fn update_schedules<R>(
    app: &AppHandle,
    f: impl FnOnce(&mut Vec<BuildSchedule>) -> Result<R, String>,
) -> Result<(R, Vec<BuildSchedule>), String> {
    let state = app.state::<BuildSchedulerState>();
    let (result, snapshot) = {
        let mut schedules = state
            .schedules
            .lock()
            .map_err(|_| "Erro de sincronização dos agendamentos".to_string())?;
        let result = f(&mut schedules)?;
        (result, schedules.clone())
    };
    storage::save_schedules(&state.data_dir, &snapshot)?;
    let _ = app.emit("build-schedules-changed", &snapshot);
    Ok((result, snapshot))
}

fn schedule_trigger(schedule: &BuildSchedule, kind: BuildTriggerKind, commit: Option<String>) -> BuildTrigger {
    BuildTrigger {
        kind,
        label: schedule.name.clone(),
        schedule_id: Some(schedule.id.clone()),
        commit,
    }
}

fn poll_remote_heads(
    data_dir: &Path,
    schedule: &BuildSchedule,
) -> (HashMap<String, String>, Option<String>) {
    let pat = vault::get_github_pat(data_dir).unwrap_or_default();
    let pat = if pat.trim().is_empty() { None } else { Some(pat.as_str()) };
    let mut observed = HashMap::new();
    let mut errors = Vec::new();
    for profile_id in &schedule.profile_ids {
        let profile = match storage::get_profile(data_dir, profile_id) {
            Ok(p) => p,
            Err(e) => {
                errors.push(e);
                continue;
            }
        };
        match query_profile_remote_head(Path::new(profile.uproject_path.trim()), &profile.git_config, pat) {
            Ok(Some(head)) => {
                observed.insert(profile_id.clone(), head.commit);
            }
            Ok(None) => {}
            Err(e) => errors.push(format!("{}: {e}", profile.name)),
        }
    }
    let error = if errors.is_empty() { None } else { Some(errors.join(" | ")) };
    (observed, error)
}

fn evaluate_git_schedule(
    data_dir: &Path,
    schedule: &BuildSchedule,
    now_iso: &str,
) -> (ScheduleRuntimeState, Vec<ScheduleFiring>) {
    let (observed, error) = poll_remote_heads(data_dir, schedule);
    let detection = detect_new_commits(&schedule.state, &observed);
    let mut state = schedule.state.clone();
    state.last_polled_at = Some(now_iso.to_string());
    state.last_seen_commits = detection.seen_commits;
    state.last_error = error;

    let firings: Vec<ScheduleFiring> = detection
        .changed_profile_ids
        .into_iter()
        .map(|profile_id| {
            let commit = observed.get(&profile_id).cloned();
            ScheduleFiring {
                trigger: schedule_trigger(schedule, BuildTriggerKind::GitCommit, commit),
                profile_ids: vec![profile_id],
            }
        })
        .collect();
    if !firings.is_empty() {
        state.last_triggered_at = Some(now_iso.to_string());
    }
    (state, firings)
}

fn tick(app: &AppHandle) {
    let state = app.state::<BuildSchedulerState>();
    let data_dir = state.data_dir.clone();
    let now = Local::now();
    let now_iso = Utc::now().to_rfc3339();

    let due: Vec<(BuildSchedule, ScheduleCheck)> = match state.schedules.lock() {
        Ok(schedules) => schedules
            .iter()
            .map(|s| (s.clone(), evaluate_schedule(s, now)))
            .filter(|(_, check)| *check != ScheduleCheck::Idle)
            .collect(),
        Err(_) => return,
    };
    if due.is_empty() {
        return;
    }

    let mut state_updates: HashMap<String, ScheduleRuntimeState> = HashMap::new();
    let mut firings = Vec::new();
    for (schedule, check) in due {
        match check {
            ScheduleCheck::Fire => {
                let mut next_state = schedule.state.clone();
                next_state.last_triggered_at = Some(now_iso.clone());
                next_state.last_error = None;
                firings.push((
                    schedule.mode.clone(),
                    ScheduleFiring {
                        trigger: schedule_trigger(&schedule, BuildTriggerKind::Schedule, None),
                        profile_ids: schedule.profile_ids.clone(),
                    },
                ));
                state_updates.insert(schedule.id.clone(), next_state);
            }
            ScheduleCheck::PollRemote => {
                let (next_state, git_firings) = evaluate_git_schedule(&data_dir, &schedule, &now_iso);
                firings.extend(git_firings.into_iter().map(|f| (schedule.mode.clone(), f)));
                state_updates.insert(schedule.id.clone(), next_state);
            }
            ScheduleCheck::Idle => {}
        }
    }

    let _ = update_schedules(app, |schedules| {
        for schedule in schedules.iter_mut() {
            if let Some(next_state) = state_updates.remove(&schedule.id) {
                schedule.state = next_state;
            }
        }
        Ok(())
    });

    for (mode, firing) in firings {
        let requests: Vec<EnqueueBuildRequest> = firing
            .profile_ids
            .iter()
            .map(|profile_id| EnqueueBuildRequest {
                profile_id: profile_id.clone(),
                mode: mode.clone(),
            })
            .collect();
        if let Err(err) = enqueue_builds(app, &requests, &firing.trigger, true) {
            record_schedule_error(app, firing.trigger.schedule_id.as_deref(), err);
        }
    }
}

fn record_schedule_error(app: &AppHandle, schedule_id: Option<&str>, error: String) {
    let Some(schedule_id) = schedule_id else {
        return;
    };
    let _ = update_schedules(app, |schedules| {
        if let Some(schedule) = schedules.iter_mut().find(|s| s.id == schedule_id) {
            schedule.state.last_error = Some(error);
        }
        Ok(())
    });
}

pub fn start_scheduler(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(STARTUP_DELAY);
        loop {
            tick(&app);
            std::thread::sleep(TICK_INTERVAL);
        }
    });
}

#[tauri::command]
pub fn list_build_schedules(app: AppHandle) -> Result<Vec<BuildSchedule>, String> {
    let state = app.state::<BuildSchedulerState>();
    let schedules = state
        .schedules
        .lock()
        .map_err(|_| "Erro de sincronização dos agendamentos".to_string())?;
    Ok(schedules.clone())
}

#[tauri::command]
pub fn save_build_schedule(
    app: AppHandle,
    schedule: BuildSchedule,
) -> Result<Vec<BuildSchedule>, String> {
    validate_schedule(&schedule)?;
    let now_iso = Utc::now().to_rfc3339();
    let (_, snapshot) = update_schedules(&app, |schedules| {
        let mut incoming = schedule;
        incoming.updated_at = now_iso.clone();
        match schedules.iter_mut().find(|s| !incoming.id.is_empty() && s.id == incoming.id) {
            Some(existing) => {
                if existing.trigger != incoming.trigger {
                    incoming.state.last_polled_at = None;
                }
                incoming.state.last_seen_commits = existing.state.last_seen_commits.clone();
                incoming.state.last_triggered_at = existing.state.last_triggered_at.clone();
                incoming.created_at = existing.created_at.clone();
                *existing = incoming;
            }
            None => {
                incoming.id = Uuid::new_v4().to_string();
                incoming.created_at = now_iso.clone();
                incoming.state = ScheduleRuntimeState::default();
                schedules.push(incoming);
            }
        }
        Ok(())
    })?;
    Ok(snapshot)
}

#[tauri::command]
pub fn delete_build_schedule(app: AppHandle, id: String) -> Result<Vec<BuildSchedule>, String> {
    let (_, snapshot) = update_schedules(&app, |schedules| {
        schedules.retain(|s| s.id != id);
        Ok(())
    })?;
    Ok(snapshot)
}

#[tauri::command]
pub fn set_build_schedule_enabled(
    app: AppHandle,
    id: String,
    enabled: bool,
) -> Result<Vec<BuildSchedule>, String> {
    let now_iso = Utc::now().to_rfc3339();
    let (_, snapshot) = update_schedules(&app, |schedules| {
        let schedule = schedules
            .iter_mut()
            .find(|s| s.id == id)
            .ok_or_else(|| "Agendamento não encontrado.".to_string())?;
        schedule.enabled = enabled;
        schedule.updated_at = now_iso;
        Ok(())
    })?;
    Ok(snapshot)
}

#[tauri::command]
pub async fn run_build_schedule_now(app: AppHandle, id: String) -> Result<usize, String> {
    let schedule = list_build_schedules(app.clone())?
        .into_iter()
        .find(|s| s.id == id)
        .ok_or_else(|| "Agendamento não encontrado.".to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let requests: Vec<EnqueueBuildRequest> = schedule
            .profile_ids
            .iter()
            .map(|profile_id| EnqueueBuildRequest {
                profile_id: profile_id.clone(),
                mode: schedule.mode.clone(),
            })
            .collect();
        let trigger = schedule_trigger(&schedule, BuildTriggerKind::Schedule, None);
        enqueue_builds(&app, &requests, &trigger, false)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}
