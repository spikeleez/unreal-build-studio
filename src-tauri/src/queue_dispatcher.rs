use crate::build_queue::{BuildQueue, NewQueuedBuild};
use crate::build_sequences::{find_sequence, package_kinds, requests_for_steps};
use crate::models::{
    BuildBatch, BuildConfiguration, BuildProfile, BuildQueueSnapshot, BuildTrigger, BuildVersionPin,
    EnqueueBuildRequest, GitTargetMode, PipelineActionMode, QueueMoveDirection, QueuedBuild,
    RunReceipt, ScheduleBuildOverrides,
};
use crate::run_launcher::{
    launch_pipeline, launch_plugin_package, LaunchError, PipelineLaunchRequest, PluginLaunchRequest, RunOutcome,
};
use crate::services::PluginService;
use crate::storage;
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
    let uses_configuration = matches!(
        request.mode,
        PipelineActionMode::FullPipeline
            | PipelineActionMode::UnrealOnly
            | PipelineActionMode::SteamOnly
    );
    if !uses_configuration || request.overrides.configuration.is_some() {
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
    let configs = if request.mode == PipelineActionMode::SteamOnly {
        vec![steam_config.clone()]
    } else {
        configs
    };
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
                mode,
                overrides,
                ..request.clone()
            }
        })
        .collect()
}

/// Turns a request into the builds it stands for, with the name of the saved sequence when it is one.
pub fn expand_request(
    profile: &BuildProfile,
    request: &EnqueueBuildRequest,
) -> Result<(String, Vec<EnqueueBuildRequest>), String> {
    match request.sequence_id.as_deref().filter(|id| !id.trim().is_empty()) {
        Some(sequence_id) => {
            let sequence = find_sequence(profile, sequence_id)?;
            let builds = requests_for_steps(profile, &sequence.steps, &request.overrides)?;
            Ok((sequence.name.clone(), builds))
        }
        None => Ok((String::new(), expand_requests_for_configurations(profile, request))),
    }
}

/// Prepares the builds of one click for the queue, linked together when there is more than one.
fn queue_entries(
    profile: &BuildProfile,
    requests: Vec<EnqueueBuildRequest>,
    name: &str,
    trigger: &BuildTrigger,
    immediate: bool,
) -> Vec<NewQueuedBuild> {
    let (configurations, platforms) = package_kinds(profile, &requests);
    let kinds = BuildBatch {
        name: name.to_string(),
        configurations,
        platforms,
        ..Default::default()
    };
    linked_entries(&profile.name, requests, kinds, trigger, immediate)
}

/// Links the builds of one click, when there is more than one, with what `shared` says about all of them.
fn linked_entries(
    owner_name: &str,
    requests: Vec<EnqueueBuildRequest>,
    shared: BuildBatch,
    trigger: &BuildTrigger,
    immediate: bool,
) -> Vec<NewQueuedBuild> {
    let total = requests.len();
    let batch = (total > 1).then(|| BuildBatch {
        id: Uuid::new_v4().to_string(),
        total,
        ..shared
    });
    requests
        .into_iter()
        .enumerate()
        .map(|(position, request)| NewQueuedBuild {
            request,
            profile_name: owner_name.to_string(),
            trigger: trigger.clone(),
            batch: batch.clone().map(|batch| BuildBatch { index: position + 1, ..batch }),
            immediate,
        })
        .collect()
}

/// Appends builds to the queue. With `skip_duplicates`, a request whose builds are all waiting already is not added twice.
pub fn enqueue_builds(
    app: &AppHandle,
    requests: &[EnqueueBuildRequest],
    trigger: &BuildTrigger,
    skip_duplicates: bool,
) -> Result<usize, String> {
    let data_dir = app.state::<BuildQueueState>().data_dir.clone();
    let mut clicks = Vec::with_capacity(requests.len());
    for request in requests {
        let profile = storage::get_profile(&data_dir, &request.profile_id)?;
        let (name, builds) = expand_request(&profile, request)?;
        clicks.push(queue_entries(&profile, builds, &name, trigger, false));
    }

    let added = with_queue(app, |queue| {
        let mut added = 0usize;
        for click in clicks {
            if skip_duplicates && click.iter().all(|new| queue.has_pending(&new.request)) {
                continue;
            }
            added += click.len();
            for new in click {
                queue.enqueue(new);
            }
        }
        added
    })?;

    if added > 0 {
        dispatch_next(app);
    }
    Ok(added)
}

/// Runs the builds of a click right away, or after the ones already running. The profile must be saved:
/// every build reads it again when its turn comes. Blocking: call from a worker thread.
pub fn start_or_enqueue(
    app: &AppHandle,
    profile: &BuildProfile,
    requests: Vec<EnqueueBuildRequest>,
    name: &str,
    trigger: &BuildTrigger,
) -> Result<RunReceipt, String> {
    start_or_enqueue_entries(app, queue_entries(profile, requests, name, trigger, true))
}

/// Packages of a plugin, one for each engine of the click. Blocking: call from a worker thread.
pub fn start_or_enqueue_plugin(
    app: &AppHandle,
    plugin_name: &str,
    requests: Vec<EnqueueBuildRequest>,
    trigger: &BuildTrigger,
) -> Result<RunReceipt, String> {
    let builds = linked_entries(plugin_name, requests, BuildBatch::default(), trigger, true);
    start_or_enqueue_entries(app, builds)
}

fn start_or_enqueue_entries(app: &AppHandle, builds: Vec<NewQueuedBuild>) -> Result<RunReceipt, String> {
    let total = builds.len();
    let batch_id = builds
        .first()
        .and_then(|new| new.batch.as_ref())
        .map(|batch| batch.id.clone());
    let receipt = |run_id: Option<String>| RunReceipt {
        queued: run_id.is_none(),
        run_id,
        batch_id,
        total,
    };

    let run_id = Uuid::new_v4().to_string();
    let Some(first) = with_queue(app, |queue| queue.start_now(builds, &run_id))? else {
        return Ok(receipt(None));
    };
    match launch_item(app, &first, &run_id) {
        Ok(()) => Ok(receipt(Some(run_id))),
        Err(LaunchError::Busy) => {
            with_queue(app, |queue| queue.return_to_pending(&first.id))?;
            Ok(receipt(None))
        }
        Err(LaunchError::Failed(error)) => {
            with_queue(app, |queue| queue.drop_click(&first))?;
            Err(error)
        }
    }
}

/// Removes what is left of the click that is running, so cancelling stops all of it.
pub fn drop_rest_of_running_click(app: &AppHandle) -> Result<(), String> {
    with_queue(app, |queue| queue.drop_rest_of_running_click())
}

/// Makes the builds left in a click use the commit its first build synced.
pub fn pin_batch_commit(app: &AppHandle, batch: &BuildBatch, commit: &str) {
    if batch.commit.is_none() && !commit.is_empty() {
        let _ = with_queue(app, |queue| queue.pin_batch_commit(&batch.id, commit));
    }
}

/// Makes the builds left in a click use the version one of them already has.
pub fn pin_batch_version(app: &AppHandle, batch: &BuildBatch, version: &BuildVersionPin) {
    if batch.version.is_none() {
        let _ = with_queue(app, |queue| queue.pin_batch_version(&batch.id, version));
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
    if let Some(platform) = overrides
        .platform
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty())
    {
        profile.unreal_config.platform = platform.to_string();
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
    if let Some(depot_ids) = &overrides.steam_depot_ids {
        for depot in profile.steam_config.depots.iter_mut() {
            depot.enabled = depot_ids.contains(&depot.id);
        }
    }
    if let Some(upload) = overrides.steam_upload {
        profile.steam_config.enabled_in_pipeline = upload;
        profile.unreal_config.enabled_in_pipeline |= upload;
    }
    if let Some(git_pull) = overrides.git_pull {
        profile.git_config.auto_pull = git_pull;
    }
}

/// Launches a build the queue already marked as running.
fn launch_item(app: &AppHandle, item: &QueuedBuild, run_id: &str) -> Result<(), LaunchError> {
    let data_dir = app.state::<BuildQueueState>().data_dir.clone();
    if let Some(target) = &item.plugin_target {
        let plugin = PluginService::new(data_dir).get(&item.profile_id).map_err(LaunchError::Failed)?;
        return launch_plugin_package(
            app,
            PluginLaunchRequest {
                plugin,
                target: target.clone(),
                batch: item.batch.clone(),
                trigger: item.trigger.clone(),
                run_id: run_id.to_string(),
            },
        );
    }
    let profile = storage::get_profile(&data_dir, &item.profile_id).map_err(LaunchError::Failed)?;
    let keep_local_files =
        with_queue(app, |queue| queue.is_package_needed_later(item)).map_err(LaunchError::Failed)?;
    launch_pipeline(
        app,
        PipelineLaunchRequest {
            profile,
            mode: item.mode.clone(),
            source: item.source.clone(),
            batch: item.batch.clone(),
            keep_local_files,
            trigger: item.trigger.clone(),
            persist_profile: false,
            overrides: item.overrides.clone(),
            run_id: Some(run_id.to_string()),
        },
    )
    .map(|_| ())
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

        match launch_item(app, &item, &run_id) {
            Ok(()) => return,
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

/// Takes a finished run out of the queue. Returns whether another build of the same click comes next.
pub fn complete_run(app: &AppHandle, outcome: &RunOutcome) -> bool {
    with_queue(app, |queue| {
        let finished = queue.running().cloned();
        queue.complete(&outcome.run_id, outcome.ok, outcome.cancelled);
        finished.is_some_and(|item| queue.continues_click_of(&item))
    })
    .unwrap_or(false)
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
    use crate::models::{BuildAction, BuildSequence, BuildStep};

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
        profile.steam_config.enabled_in_pipeline = false;
        profile.unreal_config.enabled_in_pipeline = false;
        let mut demo_depot = profile.steam_config.depots[0].clone();
        demo_depot.id = "demo".to_string();
        demo_depot.enabled = false;
        profile.steam_config.depots[0].enabled = true;
        profile.steam_config.depots.push(demo_depot);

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
            platform: Some("Linux".to_string()),
            steam_depot_ids: Some(vec!["demo".to_string()]),
            steam_upload: Some(true),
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
        assert_eq!(profile.unreal_config.platform, "Linux");
        assert!(profile.steam_config.enabled_in_pipeline);
        assert!(profile.unreal_config.enabled_in_pipeline);
        let enabled: Vec<bool> = profile.steam_config.depots.iter().map(|d| d.enabled).collect();
        assert_eq!(enabled, vec![false, true]);

        let build_only = ScheduleBuildOverrides {
            steam_upload: Some(false),
            ..Default::default()
        };
        apply_schedule_overrides(&mut profile, &build_only);
        assert!(!profile.steam_config.enabled_in_pipeline);
        assert!(profile.unreal_config.enabled_in_pipeline);
    }

    #[test]
    fn a_saved_sequence_expands_into_its_steps_and_never_falls_back() {
        let mut profile = storage::create_blank_profile("Egg Smash", "D:\\Builds");
        profile.steam_config.app_id = "480".to_string();
        profile.run_config.sequences.push(BuildSequence {
            id: "release".to_string(),
            name: "Lançamento".to_string(),
            steps: vec![
                BuildStep {
                    action: BuildAction::BuildAndSteam,
                    configuration: Some(BuildConfiguration::Shipping),
                    steam_branch: Some("default".to_string()),
                    ..Default::default()
                },
                BuildStep {
                    action: BuildAction::BuildAndSteam,
                    configuration: Some(BuildConfiguration::Development),
                    steam_branch: Some("rebirth".to_string()),
                    ..Default::default()
                },
            ],
        });
        let mut request = EnqueueBuildRequest {
            sequence_id: Some("release".to_string()),
            ..EnqueueBuildRequest::new(
                &profile.id,
                PipelineActionMode::UnrealOnly,
                ScheduleBuildOverrides {
                    branch: Some("main".to_string()),
                    ..Default::default()
                },
            )
        };

        let (name, builds) = expand_request(&profile, &request).unwrap();
        let entries = queue_entries(&profile, builds, &name, &BuildTrigger::manual(), true);
        let summary: Vec<_> = entries
            .iter()
            .map(|new| {
                let batch = new.batch.clone().unwrap();
                (
                    batch.name,
                    (batch.index, batch.total),
                    new.request.overrides.steam_live_branch.clone().unwrap(),
                    new.request.overrides.branch.clone().unwrap(),
                )
            })
            .collect();
        assert_eq!(
            summary,
            vec![
                ("Lançamento".to_string(), (1, 2), "default".to_string(), "main".to_string()),
                ("Lançamento".to_string(), (2, 2), "rebirth".to_string(), "main".to_string()),
            ]
        );
        let batches: Vec<_> = entries.iter().map(|new| new.batch.clone().unwrap()).collect();
        assert_eq!(batches[0].id, batches[1].id);
        assert_eq!(
            batches[0].configurations,
            vec![BuildConfiguration::Shipping, BuildConfiguration::Development]
        );

        request.sequence_id = Some("deleted".to_string());
        assert!(expand_request(&profile, &request).is_err());
    }

    #[test]
    fn a_single_build_is_not_a_batch() {
        let profile = storage::create_blank_profile("Egg Smash", "D:\\Builds");
        let request = EnqueueBuildRequest::new(
            &profile.id,
            PipelineActionMode::UnrealOnly,
            ScheduleBuildOverrides::default(),
        );
        let entries = queue_entries(&profile, vec![request], "", &BuildTrigger::manual(), true);
        assert!(entries[0].batch.is_none());
        assert!(entries[0].immediate);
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

        let request = |mode: PipelineActionMode, overrides: ScheduleBuildOverrides| {
            EnqueueBuildRequest::new(&profile.id, mode, overrides)
        };
        let req = request(PipelineActionMode::UnrealOnly, ScheduleBuildOverrides::default());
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
        let pinned = request(
            PipelineActionMode::FullPipeline,
            ScheduleBuildOverrides {
                configuration: Some(BuildConfiguration::Shipping),
                ..Default::default()
            },
        );
        assert_eq!(expand_requests_for_configurations(&profile, &pinned).len(), 1);

        // Full pipeline uploads to Steam only once, preferring Shipping
        let full = request(PipelineActionMode::FullPipeline, ScheduleBuildOverrides::default());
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
        let git_only = request(PipelineActionMode::GitOnly, ScheduleBuildOverrides::default());
        assert_eq!(expand_requests_for_configurations(&profile, &git_only).len(), 1);

        // An upload alone sends the same configuration the full pipeline would
        let upload = request(PipelineActionMode::SteamOnly, ScheduleBuildOverrides::default());
        let uploads = expand_requests_for_configurations(&profile, &upload);
        assert_eq!(uploads.len(), 1);
        assert_eq!(uploads[0].overrides.configuration, Some(BuildConfiguration::Shipping));
    }
}
