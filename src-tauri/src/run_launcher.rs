use crate::build_sequences::{package_kinds, separate_package_names};
use crate::models::{
    BuildBatch, BuildBatchInfo, BuildConfiguration, BuildHistoryEntry, BuildProfile, BuildSource, BuildTrigger,
    GlobalSettings, PipelineActionMode, ScheduleBuildOverrides,
};
use crate::pipeline::PipelineRun;
use crate::plugins::{execute_plugin_package, PluginEngineTarget, PluginPackageRun, PluginProfile};
use crate::runner::ActiveRunControl;
use crate::services::BuildCopyService;
use crate::{app_updater, pipeline, queue_dispatcher, storage, AppState};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};
use uuid::Uuid;

pub struct PipelineLaunchRequest {
    pub profile: BuildProfile,
    pub mode: PipelineActionMode,
    /// Package a run that does not build sends to Steam. `None` is the newest one.
    pub source: Option<BuildSource>,
    pub batch: Option<BuildBatch>,
    /// Leaves the build on disk after the cloud upload, because a later run of the same click sends it to Steam.
    pub keep_local_files: bool,
    pub trigger: BuildTrigger,
    pub persist_profile: bool,
    /// Applied after the profile is persisted, so they affect this run only.
    pub overrides: ScheduleBuildOverrides,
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
    platform: String,
    batch: Option<BuildBatchInfo>,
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
    if request.mode == PipelineActionMode::PluginPackage {
        return Err("Plugins são empacotados pela aba Plugins, não por um projeto.".to_string());
    }
    let mut profile = if request.persist_profile {
        storage::save_profile(&state.data_dir, request.profile.clone())?
    } else {
        request.profile.clone()
    };
    let kinds = match &request.batch {
        Some(batch) => (batch.configurations.clone(), batch.platforms.clone()),
        None => package_kinds(&profile, &[]),
    };
    queue_dispatcher::apply_schedule_overrides(&mut profile, &request.overrides);
    separate_package_names(&mut profile, kinds);
    let settings = storage::load_settings(&state.data_dir)?;
    Ok((profile, settings))
}

/// Work that holds the pipeline slot until it returns.
type RunJob = Box<
    dyn FnOnce(AppHandle, PathBuf, Arc<ActiveRunControl>) -> Result<Option<BuildHistoryEntry>, String> + Send,
>;

/// What is left to tidy up once no other build of the same click comes next.
type RunCleanup = Box<dyn FnOnce(AppHandle) + Send>;

/// A run that is ready to start, with what the windows are told about it.
struct PreparedRun {
    started: PipelineStartedEvent,
    job: RunJob,
    cleanup: RunCleanup,
}

/// Starts a run of a project.
/// Callers that track the run elsewhere must pass `request.run_id`, so the id is known before the run can finish.
/// Performs blocking file I/O, so async callers must invoke it from a blocking context.
pub fn launch_pipeline(
    app: &AppHandle,
    request: PipelineLaunchRequest,
) -> Result<String, LaunchError> {
    launch(app, request.run_id.clone(), |state, run_id| {
        let (profile, settings) = prepare_run(state, &request)?;
        let PipelineLaunchRequest {
            mode,
            source,
            batch,
            keep_local_files,
            trigger,
            overrides,
            ..
        } = request;
        Ok(PreparedRun {
            started: PipelineStartedEvent {
                run_id: run_id.to_string(),
                profile_id: profile.id.clone(),
                profile_name: profile.name.clone(),
                mode: mode.clone(),
                trigger: trigger.clone(),
                configuration: profile.unreal_config.configuration.clone(),
                platform: profile.unreal_config.platform.clone(),
                batch: batch.as_ref().map(BuildBatch::info),
            },
            cleanup: {
                let (profile, settings) = (profile.clone(), settings.clone());
                Box::new(move |app| {
                    BuildCopyService::release(&profile, &settings, move || !app.state::<AppState>().has_active_run())
                })
            },
            job: Box::new(move |app, data_dir, control| {
                pipeline::execute_pipeline(
                    app,
                    data_dir,
                    PipelineRun {
                        profile,
                        settings,
                        mode,
                        source,
                        batch,
                        keep_local_files,
                        trigger,
                        overrides,
                    },
                    control,
                )
            }),
        })
    })
}

pub struct PluginLaunchRequest {
    pub plugin: PluginProfile,
    pub target: PluginEngineTarget,
    pub batch: Option<BuildBatch>,
    pub trigger: BuildTrigger,
    pub run_id: String,
}

/// Starts the package of a plugin for one engine. Blocking, like `launch_pipeline`.
pub fn launch_plugin_package(app: &AppHandle, request: PluginLaunchRequest) -> Result<(), LaunchError> {
    launch(app, Some(request.run_id.clone()), |state, run_id| {
        let settings = storage::load_settings(&state.data_dir)?;
        let PluginLaunchRequest { plugin, target, batch, trigger, .. } = request;
        Ok(PreparedRun {
            started: PipelineStartedEvent {
                run_id: run_id.to_string(),
                profile_id: plugin.id.clone(),
                profile_name: plugin.name.clone(),
                mode: PipelineActionMode::PluginPackage,
                trigger: trigger.clone(),
                configuration: BuildConfiguration::Shipping,
                platform: plugin.package_config.platforms.join("+"),
                batch: batch.as_ref().map(BuildBatch::info),
            },
            cleanup: Box::new(|_| {}),
            job: Box::new(move |app, data_dir, control| {
                execute_plugin_package(
                    app,
                    data_dir,
                    PluginPackageRun { plugin, settings, target, batch, trigger },
                    control,
                )
            }),
        })
    })
    .map(|_| ())
}

/// Reserves the single pipeline slot and does the work on a worker thread.
fn launch(
    app: &AppHandle,
    run_id: Option<String>,
    prepare: impl FnOnce(&AppState, &str) -> Result<PreparedRun, String>,
) -> Result<String, LaunchError> {
    let state = app.state::<AppState>();
    let control = reserve_run_slot(&state, run_id)?;
    let run_id = control.run_id.clone();

    let PreparedRun { started, job, cleanup } = match prepare(&state, &run_id) {
        Ok(prepared) => prepared,
        Err(err) => {
            release_run_slot(app);
            return Err(LaunchError::Failed(err));
        }
    };

    let data_dir = state.data_dir.clone();
    let app_clone = app.clone();
    let _ = app.emit("pipeline-started", started);

    let thread_run_id = run_id.clone();
    std::thread::spawn(move || {
        let thread_control = Arc::clone(&control);
        let res = match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            job(app_clone.clone(), data_dir, thread_control)
        })) {
            Ok(inner) => inner,
            Err(_) => Err("Erro interno inesperado durante a execução da pipeline.".to_string()),
        };
        let outcome = RunOutcome {
            run_id: thread_run_id,
            ok: res.is_ok(),
            cancelled: control.cancelled.load(Ordering::SeqCst),
        };
        let continues = queue_dispatcher::complete_run(&app_clone, &outcome);
        if !continues {
            cleanup(app_clone.clone());
        }
        release_run_slot(&app_clone);
        let _ = app_clone.emit(
            "pipeline-finished",
            serde_json::json!({
                "runId": outcome.run_id,
                "ok": outcome.ok,
                "error": res.as_ref().err(),
                "historyEntry": res.as_ref().ok().and_then(|o| o.as_ref()),
                "continues": continues
            }),
        );
        queue_dispatcher::dispatch_next(&app_clone);
        app_updater::trigger_post_pipeline_download(app_clone);
    });

    Ok(run_id)
}
