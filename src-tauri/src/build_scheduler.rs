use crate::git_ops::{
    fetch_remote, get_git_repo_root, inspect_git_repo, query_profile_remote_head_with_override,
};
use crate::models::{
    BuildSchedule, BuildTrigger, BuildTriggerKind, EnqueueBuildRequest, GitTargetMode,
    ScheduleBranchCatalog, ScheduleBuildOverrides, ScheduleRuntimeState,
};
use crate::queue_dispatcher::enqueue_builds;
use crate::schedule_triggers::{
    detect_new_commits, evaluate_schedule, filter_changed_profiles_for_scheduled_run,
    validate_schedule, ScheduleCheck,
};
use crate::{storage, vault};
use chrono::{Local, Utc};
use std::collections::{HashMap, HashSet};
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
    overrides: ScheduleBuildOverrides,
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
        storage::save_schedules(&state.data_dir, &schedules)?;
        (result, schedules.clone())
    };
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
    let branch_override = schedule.overrides.branch.as_deref();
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
        match query_profile_remote_head_with_override(
            Path::new(profile.uproject_path.trim()),
            &profile.git_config,
            branch_override,
            pat,
        ) {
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
    state.last_status_note = None;

    let firings: Vec<ScheduleFiring> = detection
        .changed_profile_ids
        .into_iter()
        .map(|profile_id| {
            let commit = observed.get(&profile_id).cloned();
            ScheduleFiring {
                trigger: schedule_trigger(schedule, BuildTriggerKind::GitCommit, commit),
                profile_ids: vec![profile_id],
                overrides: schedule.overrides.clone(),
            }
        })
        .collect();
    if !firings.is_empty() {
        state.last_triggered_at = Some(now_iso.to_string());
    }
    (state, firings)
}

fn evaluate_scheduled_fire(
    data_dir: &Path,
    schedule: &BuildSchedule,
    now_iso: &str,
) -> (ScheduleRuntimeState, Vec<ScheduleFiring>) {
    let mut next_state = schedule.state.clone();
    next_state.last_triggered_at = Some(now_iso.to_string());
    next_state.last_error = None;
    next_state.last_status_note = None;

    if !schedule.overrides.only_if_new_commits {
        let firing = ScheduleFiring {
            trigger: schedule_trigger(schedule, BuildTriggerKind::Schedule, None),
            profile_ids: schedule.profile_ids.clone(),
            overrides: schedule.overrides.clone(),
        };
        return (next_state, vec![firing]);
    }

    let (observed, error) = poll_remote_heads(data_dir, schedule);
    let detection =
        filter_changed_profiles_for_scheduled_run(&schedule.profile_ids, &schedule.state, &observed);
    next_state.last_polled_at = Some(now_iso.to_string());
    next_state.last_seen_commits = detection.seen_commits;
    next_state.last_error = error.clone();

    if detection.changed_profile_ids.is_empty() {
        next_state.last_skipped_at = Some(now_iso.to_string());
        if error.is_none() {
            next_state.last_status_note =
                Some("Sem novos commits na branch desde o último disparo.".to_string());
        }
        return (next_state, Vec::new());
    }

    let commit = if detection.changed_profile_ids.len() == 1 {
        observed.get(&detection.changed_profile_ids[0]).cloned()
    } else {
        None
    };
    let firing = ScheduleFiring {
        trigger: schedule_trigger(schedule, BuildTriggerKind::Schedule, commit),
        profile_ids: detection.changed_profile_ids,
        overrides: schedule.overrides.clone(),
    };
    (next_state, vec![firing])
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

    let mut state_updates: HashMap<String, (String, ScheduleRuntimeState)> = HashMap::new();
    let mut firings = Vec::new();
    for (schedule, check) in due {
        match check {
            ScheduleCheck::Fire => {
                let (next_state, fire_list) =
                    evaluate_scheduled_fire(&data_dir, &schedule, &now_iso);
                firings.extend(fire_list.into_iter().map(|f| (schedule.mode.clone(), f)));
                state_updates.insert(schedule.id.clone(), (schedule.updated_at.clone(), next_state));
            }
            ScheduleCheck::PollRemote => {
                let (next_state, git_firings) = evaluate_git_schedule(&data_dir, &schedule, &now_iso);
                firings.extend(git_firings.into_iter().map(|f| (schedule.mode.clone(), f)));
                state_updates.insert(schedule.id.clone(), (schedule.updated_at.clone(), next_state));
            }
            ScheduleCheck::Idle => {}
        }
    }

    let mut applied: HashSet<String> = HashSet::new();
    let _ = update_schedules(app, |schedules| {
        for schedule in schedules.iter_mut() {
            let Some((evaluated_at_revision, next_state)) = state_updates.remove(&schedule.id) else {
                continue;
            };
            if schedule.enabled && schedule.updated_at == evaluated_at_revision {
                schedule.state = next_state;
                applied.insert(schedule.id.clone());
            }
        }
        Ok(())
    });

    for (mode, firing) in firings {
        let still_current = firing
            .trigger
            .schedule_id
            .as_ref()
            .is_some_and(|id| applied.contains(id));
        if !still_current {
            continue;
        }
        let requests: Vec<EnqueueBuildRequest> = firing
            .profile_ids
            .iter()
            .map(|profile_id| EnqueueBuildRequest {
                profile_id: profile_id.clone(),
                mode: mode.clone(),
                overrides: firing.overrides.clone(),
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
                if existing.trigger != incoming.trigger
                    || existing.overrides.branch != incoming.overrides.branch
                {
                    incoming.state.last_polled_at = None;
                }
                if existing.overrides.branch != incoming.overrides.branch {
                    incoming.state.last_seen_commits.clear();
                } else {
                    incoming.state.last_seen_commits = existing.state.last_seen_commits.clone();
                }
                incoming.state.last_triggered_at = existing.state.last_triggered_at.clone();
                incoming.state.last_skipped_at = existing.state.last_skipped_at.clone();
                incoming.state.last_status_note = None;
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
                overrides: schedule.overrides.clone(),
            })
            .collect();
        let trigger = schedule_trigger(&schedule, BuildTriggerKind::Schedule, None);
        enqueue_builds(&app, &requests, &trigger, false)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
pub async fn inspect_schedule_branches(
    app: AppHandle,
    profile_ids: Vec<String>,
    fetch_remote_refs: bool,
) -> Result<ScheduleBranchCatalog, String> {
    let data_dir = app.state::<BuildSchedulerState>().data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let pat = vault::get_github_pat(&data_dir).unwrap_or_default();
        let pat_opt = if pat.trim().is_empty() {
            None
        } else {
            Some(pat)
        };

        let mut seen_repos: HashSet<PathBuf> = HashSet::new();
        let mut seen_branches: HashSet<String> = HashSet::new();
        let mut branches: Vec<String> = Vec::new();
        let mut github_owner_repo: Option<String> = None;
        let mut default_branch: Option<String> = None;
        let mut profile_target_summary: Vec<String> = Vec::new();
        let mut warnings: Vec<String> = Vec::new();
        let mut has_git_repo = false;

        for profile_id in &profile_ids {
            let Ok(profile) = storage::get_profile(&data_dir, profile_id) else {
                continue;
            };
            let target_desc = match profile.git_config.target_mode {
                GitTargetMode::DefaultBranch => "branch padrão".to_string(),
                GitTargetMode::Branch if !profile.git_config.target_branch.trim().is_empty() => {
                    profile.git_config.target_branch.trim().to_string()
                }
                GitTargetMode::Branch => "branch padrão".to_string(),
                GitTargetMode::Commit => profile
                    .git_config
                    .target_commit
                    .as_deref()
                    .map(|c| format!("commit {}", &c[..c.len().min(7)]))
                    .unwrap_or_else(|| "commit fixo".to_string()),
            };
            profile_target_summary.push(format!("{}: {}", profile.name, target_desc));

            let uproj_trimmed = profile.uproject_path.trim();
            if uproj_trimmed.is_empty() {
                continue;
            }
            let Some(project_dir) = Path::new(uproj_trimmed).parent() else {
                continue;
            };
            let Some(repo_root) = get_git_repo_root(project_dir) else {
                continue;
            };
            has_git_repo = true;
            if !seen_repos.insert(repo_root.clone()) {
                continue;
            }

            if fetch_remote_refs {
                if let Err(err) = fetch_remote(&repo_root, pat_opt.as_deref()) {
                    warnings.push(err);
                }
            }

            match inspect_git_repo(&repo_root) {
                Ok(status) => {
                    if github_owner_repo.is_none() {
                        github_owner_repo = status.github_owner_repo.clone();
                    }
                    if default_branch.is_none() && !status.default_branch.trim().is_empty() {
                        default_branch = Some(status.default_branch.clone());
                    }
                    for b in status.branches {
                        let clean = if b.is_remote {
                            b.name
                                .split_once('/')
                                .map(|(_, rest)| rest.to_string())
                                .unwrap_or(b.name)
                        } else {
                            b.name
                        };
                        let trimmed = clean.trim();
                        if trimmed.is_empty() || trimmed == "HEAD" {
                            continue;
                        }
                        if seen_branches.insert(trimmed.to_string()) {
                            branches.push(trimmed.to_string());
                        }
                    }
                }
                Err(err) => warnings.push(err),
            }
        }

        let def_ref = default_branch.clone();
        branches.sort_by(|a, b| {
            let a_def = def_ref.as_deref() == Some(a.as_str());
            let b_def = def_ref.as_deref() == Some(b.as_str());
            b_def.cmp(&a_def).then_with(|| a.cmp(b))
        });

        Ok(ScheduleBranchCatalog {
            has_git_repo,
            github_owner_repo,
            default_branch,
            branches,
            profile_target_summary,
            warning: if warnings.is_empty() {
                None
            } else {
                Some(warnings.join(" | "))
            },
        })
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}
