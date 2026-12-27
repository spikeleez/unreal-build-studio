use crate::build_queue::BuildQueue;
use crate::models::{
    BuildBatch, BuildConfiguration, BuildProfile, BuildQueueSnapshot, BuildTrigger, BuildVersionPin,
    EnqueueBuildRequest, GitTargetMode, PipelineActionMode, QueueMoveDirection, ScheduleBuildOverrides,
};
use crate::run_launcher::{launch_pipeline, LaunchError, PipelineLaunchRequest, RunOutcome};
use crate::{storage, AppState};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};
use uuid::Uuid;

pub struct BuildQueueState {
    data_dir: PathBuf,
    queue: Mutex<BuildQueue>,
}

impl BuildQueueState {
    pub fn load(data_dir: PathBuf) -> Self {
        let snapshot = storage::load_queue(&data_dir).unwrap_or_default();
        Self {
            data_dir,
            queue: Mutex::new(BuildQueue::from_snapshot(snapshot)),
        }
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct QueueDispatchFailedEvent {
    item_id: String,
    profile_name: String,
    error: String,
}

fn with_queue<R>(app: &AppHandle, f: impl FnOnce(&mut BuildQueue) -> R) -> Result<R, String> {
    let state = app.state::<BuildQueueState>();
    let (result, snapshot) = {
        let mut queue = state
            .queue
            .lock()
            .map_err(|_| "Erro de sincronização da fila de builds".to_string())?;
        let result = f(&mut queue);
        let snapshot = queue.snapshot();
        let _ = storage::save_queue(&state.data_dir, &snapshot);
        (result, snapshot)
    };
    let _ = app.emit("build-queue-changed", &snapshot);
    Ok(result)
}

fn current_snapshot(app: &AppHandle) -> Result<BuildQueueSnapshot, String> {
    let state = app.state::<BuildQueueState>();
    let queue = state
        .queue
        .lock()
        .map_err(|_| "Erro de sincronização da fila de builds".to_string())?;
    Ok(queue.snapshot())
}

/// Expands a request into one item per selected configuration when the mode compiles Unreal
/// and no single configuration override was explicitly pinned.
///
/// Every configuration uploads to the same Steam depot and branch, so only one of them may
/// run the Steam stage: Shipping when selected, otherwise the first one. The others build,
/// zip and upload to the cloud as `UnrealOnly`.
pub fn expand_requests_for_configurations(
    profile: &BuildProfile,
    request: &EnqueueBuildRequest,
) -> Vec<EnqueueBuildRequest> {
    let compiles_unreal = matches!(
        request.mode,
        PipelineActionMode::FullPipeline | PipelineActionMode::UnrealOnly
    );
    if !compiles_unreal || request.overrides.configuration.is_some() {
        return vec![request.clone()];
    }
    let configs = profile.unreal_config.effective_configurations();
    if configs.len() <= 1 {
        return vec![request.clone()];
    }
    let steam_config = configs
        .iter()
        .find(|c| **c == BuildConfiguration::Shipping)
        .unwrap_or(&configs[0])
        .clone();
    configs
        .into_iter()
        .map(|cfg| {
            let mode = if request.mode == PipelineActionMode::FullPipeline && cfg != steam_config {
                PipelineActionMode::UnrealOnly
            } else {
                request.mode.clone()
            };
            let mut overrides = request.overrides.clone();
            overrides.configuration = Some(cfg);
            EnqueueBuildRequest {
                profile_id: request.profile_id.clone(),
                mode,
                overrides,
            }
        })
        .collect()
}

/// Appends builds to the queue. With `skip_duplicates`, a profile/mode pair already waiting is not added twice.
pub fn enqueue_builds(
    app: &AppHandle,
    requests: &[EnqueueBuildRequest],
    trigger: &BuildTrigger,
    skip_duplicates: bool,
) -> Result<usize, String> {
    let data_dir = app.state::<BuildQueueState>().data_dir.clone();
    let mut resolved = Vec::with_capacity(requests.len());
    for request in requests {
        let profile = storage::get_profile(&data_dir, &request.profile_id)?;
        let expanded = expand_requests_for_configurations(&profile, request);
        let batch = (expanded.len() > 1).then(|| BuildBatch {
            id: Uuid::new_v4().to_string(),
            version: None,
        });
        for item in expanded {
            resolved.push((item, profile.name.clone(), batch.clone()));
        }
    }

    let added = with_queue(app, |queue| {
        let mut added = 0usize;
        for (request, profile_name, batch) in &resolved {
            if skip_duplicates
                && queue.has_pending_matching(&request.profile_id, &request.mode, &request.overrides)
            {
                continue;
            }
            queue.enqueue_with_overrides(
                &request.profile_id,
                profile_name,
                request.mode.clone(),
                trigger.clone(),
                request.overrides.clone(),
                batch.clone(),
            );
            added += 1;
        }
        added
    })?;

    if added > 0 {
        dispatch_next(app);
    }
    Ok(added)
}

/// Enqueues a multi-configuration batch at the front of the queue and starts its first item
/// synchronously, returning the first item's `run_id`. Remaining configs follow automatically.
pub fn enqueue_and_start_batch(
    app: &AppHandle,
    profile: BuildProfile,
    requests: &[EnqueueBuildRequest],
    first_trigger: BuildTrigger,
) -> Result<String, String> {
    if requests.is_empty() {
        return Err("Nenhuma configuração selecionada para build.".to_string());
    }
    {
        let app_state = app.state::<AppState>();
        let guard = app_state
            .active_run
            .lock()
            .map_err(|_| "Erro de sincronização de estado".to_string())?;
        if guard.is_some() {
            return Err(LaunchError::Busy.into_message());
        }
    }

    let first_run_id = Uuid::new_v4().to_string();
    let version = BuildVersionPin::from_config(&profile.version_config);
    let batch = BuildBatch {
        id: Uuid::new_v4().to_string(),
        version: Some(version.clone()),
    };
    let entries: Vec<_> = requests
        .iter()
        .enumerate()
        .map(|(idx, req)| {
            let trig = if idx == 0 {
                first_trigger.clone()
            } else {
                BuildTrigger::queue()
            };
            (
                req.profile_id.clone(),
                profile.name.clone(),
                req.mode.clone(),
                trig,
                req.overrides.clone(),
            )
        })
        .collect();

    let Some((first_item, created_ids)) =
        with_queue(app, |queue| queue.enqueue_batch_and_take_first(entries, &batch, &first_run_id))?
    else {
        return Err(LaunchError::Busy.into_message());
    };

    match launch_pipeline(
        app,
        PipelineLaunchRequest {
            profile,
            mode: first_item.mode,
            existing_output_override: None,
            trigger: first_item.trigger,
            persist_profile: false,
            overrides: first_item.overrides,
            version: Some(version),
            run_id: Some(first_run_id),
        },
    ) {
        Ok(run_id) => Ok(run_id),
        Err(err) => {
            let _ = with_queue(app, |queue| queue.drop_items(&created_ids));
            Err(err.into_message())
        }
    }
}

pub fn apply_schedule_overrides(profile: &mut BuildProfile, overrides: &ScheduleBuildOverrides) {
    if let Some(branch) = overrides
        .branch
        .as_deref()
        .map(str::trim)
        .filter(|b| !b.is_empty())
    {
        profile.git_config.enabled_in_pipeline = true;
        profile.git_config.follow_checkout = false;
        profile.git_config.target_mode = GitTargetMode::Branch;
        profile.git_config.target_branch = branch.to_string();
        profile.git_config.target_commit = None;
    }
    if let Some(config) = &overrides.configuration {
        profile.unreal_config.configuration = config.clone();
    }
    if let Some(clean) = overrides.clean_build {
        profile.unreal_config.clean = clean;
        profile.unreal_config.incremental_cook = !clean;
    }
    if let Some(create_zip) = overrides.create_zip {
        profile.output_config.create_zip = create_zip;
    }
    if let Some(steam_branch) = &overrides.steam_live_branch {
        profile.steam_config.set_live_branch = steam_branch.trim().to_string();
    }
    if let Some(preview_only) = overrides.steam_preview_only {
        profile.steam_config.preview_only = preview_only;
    }
    if let Some(git_pull) = overrides.git_pull {
        profile.git_config.auto_pull = git_pull;
    }
}

/// Starts the next queued build when no pipeline is running. Blocking: call from a worker thread.
pub fn dispatch_next(app: &AppHandle) {
    loop {
        let run_id = Uuid::new_v4().to_string();
        let Ok(Some(item)) = with_queue(app, |queue| {
            let item = queue.take_next()?;
            queue.attach_run(&item.id, &run_id);
            Some(item)
        }) else {
            return;
        };

        let data_dir = app.state::<BuildQueueState>().data_dir.clone();
        let launch = storage::get_profile(&data_dir, &item.profile_id)
            .map_err(LaunchError::Failed)
            .and_then(|profile| {
                let version = item.batch.as_ref().map(|batch| {
                    batch
                        .version
                        .clone()
                        .unwrap_or_else(|| BuildVersionPin::from_config(&profile.version_config))
                });
                launch_pipeline(
                    app,
                    PipelineLaunchRequest {
                        profile,
                        mode: item.mode.clone(),
                        existing_output_override: None,
                        trigger: item.trigger.clone(),
                        persist_profile: false,
                        overrides: item.overrides.clone(),
                        version: version.clone(),
                        run_id: Some(run_id),
                    },
                )
                .map(|_| version)
            });

        match launch {
            Ok(version) => {
                if let (Some(batch), Some(version)) = (&item.batch, version) {
                    let _ = with_queue(app, |queue| queue.pin_batch_version(&batch.id, &version));
                }
                return;
            }
            Err(LaunchError::Busy) => {
                let _ = with_queue(app, |queue| queue.return_to_pending(&item.id));
                return;
            }
            Err(LaunchError::Failed(error)) => {
                let _ = with_queue(app, |queue| queue.drop_item(&item.id));
                let _ = app.emit(
                    "build-queue-dispatch-failed",
                    QueueDispatchFailedEvent {
                        item_id: item.id.clone(),
                        profile_name: item.profile_name.clone(),
                        error,
                    },
                );
            }
        }
    }
}

pub fn on_run_finished(app: &AppHandle, outcome: &RunOutcome) {
    let _ = with_queue(app, |queue| {
        queue.complete(&outcome.run_id, outcome.ok, outcome.cancelled)
    });
    dispatch_next(app);
}

fn spawn_dispatch(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || dispatch_next(&app));
}

#[tauri::command]
pub fn get_build_queue(app: AppHandle) -> Result<BuildQueueSnapshot, String> {
    current_snapshot(&app)
}

#[tauri::command]
pub async fn enqueue_profile_builds(
    app: AppHandle,
    requests: Vec<EnqueueBuildRequest>,
) -> Result<BuildQueueSnapshot, String> {
    let worker_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        enqueue_builds(&worker_app, &requests, &BuildTrigger::queue(), false)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))??;
    current_snapshot(&app)
}

#[tauri::command]
pub fn remove_queued_build(app: AppHandle, item_id: String) -> Result<BuildQueueSnapshot, String> {
    with_queue(&app, |queue| queue.remove_pending(&item_id))?;
    current_snapshot(&app)
}

#[tauri::command]
pub fn move_queued_build(
    app: AppHandle,
    item_id: String,
    direction: QueueMoveDirection,
) -> Result<BuildQueueSnapshot, String> {
    with_queue(&app, |queue| queue.move_pending(&item_id, direction))?;
    current_snapshot(&app)
}

#[tauri::command]
pub fn clear_build_queue(app: AppHandle) -> Result<BuildQueueSnapshot, String> {
    with_queue(&app, |queue| queue.clear_pending())?;
    current_snapshot(&app)
}

#[tauri::command]
pub fn set_build_queue_paused(
    app: AppHandle,
    paused: bool,
) -> Result<BuildQueueSnapshot, String> {
    with_queue(&app, |queue| queue.set_paused(paused))?;
    if !paused {
        spawn_dispatch(&app);
    }
    current_snapshot(&app)
}

#[tauri::command]
pub fn set_build_queue_stop_on_failure(
    app: AppHandle,
    stop_on_failure: bool,
) -> Result<BuildQueueSnapshot, String> {
    with_queue(&app, |queue| queue.set_stop_on_failure(stop_on_failure))?;
    current_snapshot(&app)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{BuildConfiguration, PipelineActionMode};

    #[test]
    fn schedule_overrides_apply_without_losing_branch_and_deduplicate_per_override() {
        let mut profile = storage::create_blank_profile("Egg Smash", "D:\\Builds");
        profile.git_config.enabled_in_pipeline = false;
        profile.git_config.target_mode = GitTargetMode::Commit;
        profile.git_config.target_commit = Some("deadbeef".to_string());
        profile.unreal_config.configuration = BuildConfiguration::Development;
        profile.unreal_config.clean = false;
        profile.unreal_config.incremental_cook = true;
        profile.output_config.create_zip = false;
        profile.steam_config.set_live_branch = "beta".to_string();
        profile.steam_config.preview_only = false;

        let ov_release = ScheduleBuildOverrides {
            branch: Some("release".to_string()),
            configuration: Some(BuildConfiguration::Shipping),
            clean_build: Some(true),
            create_zip: Some(true),
            steam_live_branch: Some("nightly".to_string()),
            steam_preview_only: Some(true),
            git_pull: Some(false),
            only_if_new_commits: true,
            version: None,
        };

        apply_schedule_overrides(&mut profile, &ov_release);
        assert!(profile.git_config.enabled_in_pipeline);
        assert_eq!(profile.git_config.target_mode, GitTargetMode::Branch);
        assert_eq!(profile.git_config.target_branch, "release");
        assert!(profile.git_config.target_commit.is_none());
        assert_eq!(profile.unreal_config.configuration, BuildConfiguration::Shipping);
        assert!(profile.unreal_config.clean);
        assert!(!profile.unreal_config.incremental_cook);
        assert!(profile.output_config.create_zip);
        assert_eq!(profile.steam_config.set_live_branch, "nightly");
        assert!(profile.steam_config.preview_only);
        assert!(!profile.git_config.auto_pull);

        let mut queue = BuildQueue::default();
        queue.enqueue_with_overrides(
            &profile.id,
            &profile.name,
            PipelineActionMode::FullPipeline,
            BuildTrigger::manual(),
            ov_release.clone(),
            None,
        );
        assert!(queue.has_pending_matching(
            &profile.id,
            &PipelineActionMode::FullPipeline,
            &ov_release
        ));

        let ov_dev = ScheduleBuildOverrides {
            branch: Some("develop".to_string()),
            ..Default::default()
        };
        assert!(!queue.has_pending_matching(
            &profile.id,
            &PipelineActionMode::FullPipeline,
            &ov_dev
        ));
    }

    #[test]
    fn multi_config_profile_expands_compile_requests_only_without_explicit_override() {
        let mut profile = storage::create_blank_profile("Egg Smash", "D:\\Builds");
        profile.unreal_config.configuration = BuildConfiguration::Development;
        profile.unreal_config.configurations = vec![
            BuildConfiguration::Development,
            BuildConfiguration::Shipping,
            BuildConfiguration::Test,
        ];

        let req = EnqueueBuildRequest {
            profile_id: profile.id.clone(),
            mode: PipelineActionMode::UnrealOnly,
            overrides: ScheduleBuildOverrides::default(),
        };
        let expanded = expand_requests_for_configurations(&profile, &req);
        let cfgs: Vec<Option<BuildConfiguration>> = expanded
            .iter()
            .map(|r| r.overrides.configuration.clone())
            .collect();
        assert_eq!(
            cfgs,
            vec![
                Some(BuildConfiguration::Development),
                Some(BuildConfiguration::Shipping),
                Some(BuildConfiguration::Test),
            ]
        );

        // Explicit single-config override stays single
        let pinned = EnqueueBuildRequest {
            profile_id: profile.id.clone(),
            mode: PipelineActionMode::FullPipeline,
            overrides: ScheduleBuildOverrides {
                configuration: Some(BuildConfiguration::Shipping),
                ..Default::default()
            },
        };
        assert_eq!(expand_requests_for_configurations(&profile, &pinned).len(), 1);

        // Full pipeline uploads to Steam only once, preferring Shipping
        let full = EnqueueBuildRequest {
            profile_id: profile.id.clone(),
            mode: PipelineActionMode::FullPipeline,
            overrides: ScheduleBuildOverrides::default(),
        };
        let modes: Vec<PipelineActionMode> = expand_requests_for_configurations(&profile, &full)
            .into_iter()
            .map(|r| r.mode)
            .collect();
        assert_eq!(
            modes,
            vec![
                PipelineActionMode::UnrealOnly,
                PipelineActionMode::FullPipeline,
                PipelineActionMode::UnrealOnly,
            ]
        );

        // Non-compile mode (e.g. GitOnly) stays single
        let git_only = EnqueueBuildRequest {
            profile_id: profile.id.clone(),
            mode: PipelineActionMode::GitOnly,
            overrides: ScheduleBuildOverrides::default(),
        };
        assert_eq!(expand_requests_for_configurations(&profile, &git_only).len(), 1);
    }
}
