use crate::models::{
    BuildConfiguration, BuildProfile, BuildTrigger, BuildVersionPin, GlobalSettings,
    PipelineActionMode, ScheduleBuildOverrides,
};
use crate::runner::ActiveRunControl;
use crate::{app_updater, pipeline, queue_dispatcher, storage, AppState};
use serde::Serialize;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};
use uuid::Uuid;

pub struct PipelineLaunchRequest {
    pub profile: BuildProfile,
    pub mode: PipelineActionMode,
    pub existing_output_override: Option<String>,
    pub trigger: BuildTrigger,
    pub persist_profile: bool,
    /// Applied after the profile is persisted, so they affect this run only.
    pub overrides: ScheduleBuildOverrides,
    /// Replaces the profile's version for this run only: the one its batch started with.
    pub version: Option<BuildVersionPin>,
    pub run_id: Option<String>,
}

#[derive(Debug)]
pub enum LaunchError {
    Busy,
    Failed(String),
}

impl LaunchError {
    pub fn into_message(self) -> String {
        match self {
            LaunchError::Busy => {
                "Já existe uma execução em andamento. Aguarde concluir ou cancele primeiro."
                    .to_string()
            }
            LaunchError::Failed(msg) => msg,
        }
    }
}

#[derive(Debug, Clone)]
pub struct RunOutcome {
    pub run_id: String,
    pub ok: bool,
    pub cancelled: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct PipelineStartedEvent {
    run_id: String,
    profile_id: String,
    profile_name: String,
    mode: PipelineActionMode,
    trigger: BuildTrigger,
    configuration: BuildConfiguration,
}

fn reserve_run_slot(
    state: &AppState,
    run_id: Option<String>,
) -> Result<Arc<ActiveRunControl>, LaunchError> {
    let mut guard = state
        .active_run
        .lock()
        .map_err(|_| LaunchError::Failed("Erro de sincronização de estado".to_string()))?;
    if guard.is_some() {
        return Err(LaunchError::Busy);
    }
    let run_id = run_id.unwrap_or_else(|| Uuid::new_v4().to_string());
    let control = Arc::new(ActiveRunControl::new(run_id));
    *guard = Some(Arc::clone(&control));
    Ok(control)
}

fn release_run_slot(app: &AppHandle) {
    if let Ok(mut guard) = app.state::<AppState>().active_run.lock() {
        *guard = None;
    }
}

fn prepare_run(
    state: &AppState,
    request: &PipelineLaunchRequest,
) -> Result<(BuildProfile, GlobalSettings), String> {
    let mut profile = if request.persist_profile {
        storage::save_profile(&state.data_dir, request.profile.clone())?
    } else {
        request.profile.clone()
    };
    queue_dispatcher::apply_schedule_overrides(&mut profile, &request.overrides);
    if let Some(version) = &request.version {
        version.apply_to(&mut profile.version_config);
    }
    let settings = storage::load_settings(&state.data_dir)?;
    Ok((profile, settings))
}

/// Reserves the single pipeline slot and runs the pipeline on a worker thread.
/// Callers that track the run elsewhere must pass `request.run_id`, so the id is known before the run can finish.
/// Performs blocking file I/O, so async callers must invoke it from a blocking context.
pub fn launch_pipeline(
    app: &AppHandle,
    request: PipelineLaunchRequest,
) -> Result<String, LaunchError> {
    let state = app.state::<AppState>();
    let control = reserve_run_slot(&state, request.run_id.clone())?;

    let (profile, settings) = match prepare_run(&state, &request) {
        Ok(prepared) => prepared,
        Err(err) => {
            release_run_slot(app);
            return Err(LaunchError::Failed(err));
        }
    };

    let run_id = control.run_id.clone();
    let data_dir = state.data_dir.clone();
    let app_clone = app.clone();
    let PipelineLaunchRequest {
        mode,
        existing_output_override,
        trigger,
        ..
    } = request;

    let _ = app.emit(
        "pipeline-started",
        PipelineStartedEvent {
            run_id: run_id.clone(),
            profile_id: profile.id.clone(),
            profile_name: profile.name.clone(),
            mode: mode.clone(),
            trigger: trigger.clone(),
            configuration: profile.unreal_config.configuration.clone(),
        },
    );

    let thread_run_id = run_id.clone();
    std::thread::spawn(move || {
        let thread_control = Arc::clone(&control);
        let res = match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            pipeline::execute_pipeline(
                app_clone.clone(),
                data_dir,
                profile,
                settings,
                mode,
                existing_output_override,
                thread_control,
                trigger,
            )
        })) {
            Ok(inner) => inner,
            Err(_) => Err("Erro interno inesperado durante a execução da pipeline.".to_string()),
        };
        release_run_slot(&app_clone);

        let _ = app_clone.emit(
            "pipeline-finished",
            serde_json::json!({
                "runId": thread_run_id,
                "ok": res.is_ok(),
                "error": res.as_ref().err(),
                "historyEntry": res.as_ref().ok().and_then(|o| o.as_ref())
            }),
        );

        let outcome = RunOutcome {
            run_id: thread_run_id,
            ok: res.is_ok(),
            cancelled: control.cancelled.load(Ordering::SeqCst),
        };
        queue_dispatcher::on_run_finished(&app_clone, &outcome);
        app_updater::trigger_post_pipeline_download(app_clone);
    });

    Ok(run_id)
}
