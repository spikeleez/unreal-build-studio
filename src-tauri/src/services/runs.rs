use super::run_blocking;
use crate::models::{
    BuildProfile, BuildTrigger, EnqueueBuildRequest, PipelineActionMode, PreflightReport,
    ScheduleBuildOverrides,
};
use crate::runner::ActiveRunControl;
use crate::{preflight, queue_dispatcher, run_launcher, storage, vault, AppState};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Manager};

pub(crate) struct RunRequest {
    pub(crate) profile: BuildProfile,
    pub(crate) mode: PipelineActionMode,
    pub(crate) existing_output_override: Option<String>,
    pub(crate) trigger: BuildTrigger,
    pub(crate) persist_profile: bool,
    pub(crate) overrides: ScheduleBuildOverrides,
}

pub(crate) async fn start(app: AppHandle, request: RunRequest) -> Result<String, String> {
    run_blocking(move || {
        let compiles_unreal = matches!(
            request.mode,
            PipelineActionMode::FullPipeline | PipelineActionMode::UnrealOnly
        );
        let configs = request.profile.unreal_config.effective_configurations();
        if compiles_unreal && request.overrides.configuration.is_none() && configs.len() > 1 {
            let data_dir = app.state::<AppState>().data_dir.clone();
            let saved = if request.persist_profile {
                storage::save_profile(&data_dir, request.profile.clone())?
            } else {
                request.profile.clone()
            };
            let batch: Vec<EnqueueBuildRequest> = configs
                .into_iter()
                .map(|cfg| {
                    let mut overrides = request.overrides.clone();
                    overrides.configuration = Some(cfg);
                    EnqueueBuildRequest {
                        profile_id: saved.id.clone(),
                        mode: request.mode.clone(),
                        overrides,
                    }
                })
                .collect();
            return queue_dispatcher::enqueue_and_start_batch(
                &app,
                saved,
                &batch,
                request.trigger,
            );
        }

        run_launcher::launch_pipeline(
            &app,
            run_launcher::PipelineLaunchRequest {
                profile: request.profile,
                mode: request.mode,
                existing_output_override: request.existing_output_override,
                trigger: request.trigger,
                persist_profile: request.persist_profile,
                overrides: request.overrides,
                run_id: None,
            },
        )
        .map_err(run_launcher::LaunchError::into_message)
    })
    .await
}

pub(crate) async fn preflight(
    data_dir: PathBuf,
    profile: BuildProfile,
    mode: PipelineActionMode,
    existing_output_override: Option<String>,
) -> Result<PreflightReport, String> {
    run_blocking(move || {
        let settings = storage::load_settings(&data_dir)?;
        let secrets = vault::get_profile_secrets(&data_dir, &profile.id).unwrap_or_default();
        Ok(preflight::run_preflight(&preflight::PreflightInput {
            profile: &profile,
            settings: &settings,
            mode: &mode,
            secrets: &secrets,
            existing_output_override: existing_output_override.as_deref(),
        }))
    })
    .await
}

pub(crate) fn cancel(state: &AppState) -> Result<(), String> {
    with_active_run(state, "Nenhuma pipeline rodando no momento.", |ctrl| {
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
