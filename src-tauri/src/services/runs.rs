use super::{plugins, run_blocking};
use crate::build_packages::{entry_id_of, list_packages, resolve_upload_content};
use crate::build_sequences::{
    find_sequence, package_id_of, requests_for_steps, retry_request, ResolvedStep,
};
use crate::models::{
    BuildProfile, BuildSource, BuildStep, BuildTrigger, EnqueueBuildRequest, GlobalSettings,
    PipelineActionMode, PreflightReport, RunReceipt, ScheduleBuildOverrides,
};
use crate::plan::uses_finished_build;
use crate::runner::ActiveRunControl;
use crate::{preflight, queue_dispatcher, run_launcher, storage, vault, AppState};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::{AppHandle, Manager};

pub(crate) struct RunRequest {
    pub(crate) profile: BuildProfile,
    pub(crate) mode: PipelineActionMode,
    pub(crate) source: Option<BuildSource>,
    pub(crate) trigger: BuildTrigger,
    pub(crate) persist_profile: bool,
    pub(crate) overrides: ScheduleBuildOverrides,
}

/// Starts a run right away and refuses when another one is in progress.
pub(crate) async fn start(app: AppHandle, request: RunRequest) -> Result<String, String> {
    run_blocking(move || {
        let single = EnqueueBuildRequest {
            source: request.source.clone(),
            ..EnqueueBuildRequest::new(
                &request.profile.id,
                request.mode.clone(),
                request.overrides.clone(),
            )
        };
        let mut builds = queue_dispatcher::expand_requests_for_configurations(&request.profile, &single);
        if builds.len() > 1 {
            let state = app.state::<AppState>();
            if state.has_active_run() {
                return Err(run_launcher::LaunchError::Busy.into_message());
            }
            let saved = if request.persist_profile {
                storage::save_profile(&state.data_dir, request.profile)?
            } else {
                request.profile
            };
            for build in &mut builds {
                build.profile_id = saved.id.clone();
            }
            let receipt =
                queue_dispatcher::start_or_enqueue(&app, &saved, builds, "", &request.trigger)?;
            return receipt
                .run_id
                .ok_or_else(|| run_launcher::LaunchError::Busy.into_message());
        }

        run_launcher::launch_pipeline(
            &app,
            run_launcher::PipelineLaunchRequest {
                profile: request.profile,
                mode: request.mode,
                source: request.source,
                batch: None,
                keep_local_files: false,
                trigger: request.trigger,
                persist_profile: request.persist_profile,
                overrides: builds.remove(0).overrides,
                run_id: None,
            },
        )
        .map_err(run_launcher::LaunchError::into_message)
    })
    .await
}

/// What one click runs on a project.
pub(crate) enum ClickTarget {
    Steps { steps: Vec<BuildStep>, name: String },
    Sequence { id: String },
}

/// Runs every build of a click now, or after the ones already running.
pub(crate) async fn start_click(
    app: AppHandle,
    profile_id: String,
    target: ClickTarget,
    shared: ScheduleBuildOverrides,
    trigger: BuildTrigger,
) -> Result<RunReceipt, String> {
    run_blocking(move || {
        let state = app.state::<AppState>();
        let profile = storage::get_profile(&state.data_dir, &profile_id)?;
        let (steps, name) = match target {
            ClickTarget::Steps { steps, name } => (steps, name),
            ClickTarget::Sequence { id } => {
                let sequence = find_sequence(&profile, &id)?;
                (sequence.steps.clone(), sequence.name.clone())
            }
        };
        let requests = requests_for_steps(&profile, &steps, &shared)?;
        if profile.automation.run_preflight && !state.has_active_run() {
            check_requests(&state.data_dir, &profile, &requests)?;
        }
        queue_dispatcher::start_or_enqueue(&app, &profile, requests, &name, &trigger)
    })
    .await
}

/// Runs a build of the history again with the same choices.
pub(crate) async fn retry(
    app: AppHandle,
    entry_id: String,
    trigger: BuildTrigger,
) -> Result<RunReceipt, String> {
    run_blocking(move || {
        let state = app.state::<AppState>();
        let history = storage::load_history(&state.data_dir)?;
        let entry = history
            .iter()
            .find(|entry| entry.id == entry_id)
            .ok_or_else(|| "Esta build não está mais no histórico.".to_string())?;
        if let Some(request) = entry.request.clone().filter(|request| request.plugin_target.is_some()) {
            return plugins::start(&app, vec![request], &entry.profile_id, &trigger);
        }
        let profile = storage::get_profile(&state.data_dir, &entry.profile_id)?;
        let is_package_available = list_packages(&profile.id, &history, &|path| path.exists())
            .iter()
            .any(|build| entry_id_of(build) == Some(package_id_of(entry)));
        let request = retry_request(entry, is_package_available);
        queue_dispatcher::start_or_enqueue(&app, &profile, vec![request], "", &trigger)
    })
    .await
}

/// Finds what would stop any build of the click before the first one spends hours running.
fn check_requests(
    data_dir: &Path,
    profile: &BuildProfile,
    requests: &[EnqueueBuildRequest],
) -> Result<(), String> {
    let settings = storage::load_settings(data_dir)?;
    for request in requests {
        let mut planned = profile.clone();
        queue_dispatcher::apply_schedule_overrides(&mut planned, &request.overrides);
        let report =
            check_profile(data_dir, &settings, &planned, &request.mode, request.source.as_ref());
        if report.has_errors {
            let errors = preflight::format_blocking_errors(&report);
            return Err(if requests.len() > 1 {
                format!("{}: {errors}", ResolvedStep::new(&planned, &BuildStep::default()).label())
            } else {
                errors
            });
        }
    }
    Ok(())
}

fn check_profile(
    data_dir: &Path,
    settings: &GlobalSettings,
    profile: &BuildProfile,
    mode: &PipelineActionMode,
    source: Option<&BuildSource>,
) -> PreflightReport {
    let secrets = vault::get_profile_secrets(data_dir, &profile.id).unwrap_or_default();
    let has_package = uses_finished_build(mode, source) && source != Some(&BuildSource::Batch);
    let upload_content = has_package.then(|| {
        let history = storage::load_history(data_dir).unwrap_or_default();
        resolve_upload_content(profile, source, None, &history)
    });
    preflight::run_preflight(&preflight::PreflightInput {
        data_dir,
        profile,
        settings,
        mode,
        secrets: &secrets,
        upload_content: upload_content.as_ref(),
    })
}

pub(crate) async fn preflight(
    data_dir: PathBuf,
    profile: BuildProfile,
    mode: PipelineActionMode,
    source: Option<BuildSource>,
) -> Result<PreflightReport, String> {
    run_blocking(move || {
        let settings = storage::load_settings(&data_dir)?;
        Ok(check_profile(&data_dir, &settings, &profile, &mode, source.as_ref()))
    })
    .await
}

/// Cancels the run in progress and what is left of its click, or only the current build.
pub(crate) fn cancel(app: &AppHandle, only_current: bool) -> Result<(), String> {
    with_active_run(&app.state(), "Nenhuma pipeline rodando no momento.", |ctrl| {
        if !only_current {
            queue_dispatcher::drop_rest_of_running_click(app)?;
        }
        ctrl.cancel();
        Ok(())
    })
}

pub(crate) fn send_steam_guard_input(state: &AppState, code: &str) -> Result<(), String> {
    with_active_run(state, "Nenhum processo SteamCMD ativo.", |ctrl| {
        ctrl.send_pty_input(code)
    })
}

fn with_active_run<F>(state: &AppState, idle_message: &str, action: F) -> Result<(), String>
where
    F: FnOnce(&Arc<ActiveRunControl>) -> Result<(), String>,
{
    let guard = state
        .active_run
        .lock()
        .map_err(|_| "Erro de sincronização".to_string())?;
    match guard.as_ref() {
        Some(ctrl) => action(ctrl),
        None => Err(idle_message.to_string()),
    }
}
