use crate::build_packages::{
    deliveries_of, entry_id_of, package_staging_root, prepare_package, replaces_older_build,
    resolve_upload_content, PackageDeliveries, PrepareStep, PreparedPackage, UploadContent,
};
use crate::build_source::{
    builds_without_repository, sync_repository_for_build, BuildCopyLocation, BuildSourceRequest,
    SyncObserver,
};
use crate::cloud_storage::{
    cleanup_local_artifacts_after_cloud_upload, download_build_archive, resolve_auto_cloud_staging_root,
};
use crate::config_variants::{
    backup_root, find_config_variant, recover_interrupted_sessions, ConfigVariantApplier,
    ConfigVariantSession, OverlayRegistry,
};
use crate::discovery::{
    discover_unreal_engines, inspect_steam_sdk, inspect_uproject,
};
use crate::git_ops::{create_build_tag, inspect_git_repo};
use crate::hooks::{HookContext, HookRunner};
use crate::notifications::{BuildNotification, BuildNotifier};
use crate::plan::{uses_finished_build, PipelinePlan};
use crate::preflight::{format_blocking_errors, run_preflight, PreflightInput};
use crate::models::{
    BuildBatch, BuildConfiguration, BuildHistoryEntry, BuildProfile, BuildSource, BuildStatus,
    BuildTrigger, BuildVersionPin, EnqueueBuildRequest, GlobalSettings, HookStage,
    PackageStorage, PackagedBuild, PipelineActionMode, PipelineProgressEvent,
    PipelineStageCompletedEvent, PreflightStatus, ProfileSecrets, ScheduleBuildOverrides,
    SteamLiveStatus, SteamSdkInfo, WebhookTestResult, STEAM_STAGE, UNREAL_STAGE,
};
use crate::output_mgr::{
    cleanup_folder_after_zip, compress_folder_to_zip, dir_size_bytes, enforce_retention_policy, existing_group_dir,
    resolve_output_layout, resolve_zip_path_for_output, OutputRenderContext, RetentionScope,
};
use crate::queue_dispatcher::pin_batch_commit;
use crate::run_version::{reserve_run_version, settle_run_version, RunVersion};
use crate::runner::{run_streaming_cmd_line, ActiveRunControl, LogSink};
use crate::storage_targets;
use crate::steam::run_steampipe_upload;
use crate::storage::{
    append_history_entry, get_logs_dir, get_profile, load_history, save_profile,
};
use crate::unreal::{
    build_compile_cpp_cmd, build_generate_project_files_cmd, build_uat_command_string,
    check_engine_version_warning, engine_not_found_message, resolve_engine_for_project,
};
use crate::steam_live::{self, DefaultBranchRelease};
use crate::vault::{get_github_pat, get_profile_secrets};
use crate::versioning::{
    format_steam_description, format_version, short_sha, update_default_game_ini_version,
    VersionParts,
};
use chrono::Utc;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Instant;
use tauri::{AppHandle, Emitter};

pub(crate) fn emit_progress(
    app: &AppHandle,
    run_id: &str,
    stage: &str,
    stage_index: usize,
    total_stages: usize,
    percent: u8,
    message: &str,
    running: bool,
    status: Option<&str>,
) {
    let _ = app.emit(
        "pipeline-progress",
        PipelineProgressEvent {
            run_id: run_id.to_string(),
            stage: stage.to_string(),
            stage_index,
            total_stages,
            percent,
            message: message.to_string(),
            running,
            status: status.map(|s| s.to_string()),
        },
    );
}

/// Everything that defines one run. `profile` already carries the choices made for it.
pub struct PipelineRun {
    pub profile: BuildProfile,
    pub settings: GlobalSettings,
    pub mode: PipelineActionMode,
    pub source: Option<BuildSource>,
    pub batch: Option<BuildBatch>,
    pub keep_local_files: bool,
    pub trigger: BuildTrigger,
    /// Already applied to `profile`. Kept so the run can be started again.
    pub overrides: ScheduleBuildOverrides,
}

impl PipelineRun {
    fn request(&self) -> EnqueueBuildRequest {
        EnqueueBuildRequest {
            source: self.source.clone(),
            ..EnqueueBuildRequest::new(&self.profile.id, self.mode.clone(), self.overrides.clone())
        }
    }

    /// Continues a build that failed after Unreal finished, instead of making one.
    fn delivers_finished_build(&self) -> bool {
        matches!(self.mode, PipelineActionMode::FullPipeline | PipelineActionMode::UnrealOnly)
            && self.source.is_some()
    }

    fn batch_id(&self) -> Option<&str> {
        self.batch.as_ref().map(|batch| batch.id.as_str())
    }

    /// Makes the run describe the package it sends, not the next build of the project.
    fn adopt_package(&mut self, build: &PackagedBuild) {
        let profile = &mut self.profile;
        profile.unreal_config.platform = build.platform.clone();
        if let Some(configuration) = BuildConfiguration::from_name(&build.configuration) {
            profile.unreal_config.configuration = configuration;
        }
        profile.unreal_config.config_variant = build.config_variant.clone().unwrap_or_default();
        BuildVersionPin {
            build_number: build.build_number,
            pre_release: String::new(),
            version_template: build.version.clone(),
            ..BuildVersionPin::from_config(&profile.version_config)
        }
        .apply_to(&mut profile.version_config);
        profile.steam_config.follow_package();
    }
}

pub fn execute_pipeline(
    app: AppHandle,
    data_dir: PathBuf,
    mut run: PipelineRun,
    control: Arc<ActiveRunControl>,
) -> Result<Option<BuildHistoryEntry>, String> {
    let run_id = control.run_id.clone();
    let timing = RunTiming {
        started_at: Utc::now().to_rfc3339(),
        timer: Instant::now(),
        log_file_path: get_logs_dir(&data_dir).join(format!("{run_id}.log")),
    };
    let sink = LogSink::new(app.clone(), run_id.clone(), &timing.log_file_path);
    let mut artifacts = RunArtifacts::default();

    let content = uses_finished_build(&run.mode, run.source.as_ref()).then(|| {
        let history = load_history(&data_dir).unwrap_or_default();
        let found = resolve_upload_content(&run.profile, run.source.as_ref(), run.batch_id(), &history);
        if let Ok(UploadContent::Package(build)) = &found {
            run.adopt_package(build);
            let source_entry = history.iter().find(|entry| entry_id_of(build) == Some(&entry.id));
            if let Some(entry) = source_entry {
                artifacts.deliveries = deliveries_of(&entry.id, &history, &|path| path.exists());
                artifacts.replaces_older_build = replaces_older_build(entry, &history);
            }
            artifacts.record_package(build, source_entry);
        }
        found
    });

    let compiles = PipelinePlan::for_run(&run.mode, &run.profile, run.source.as_ref()).run_unreal;
    if compiles {
        emit_progress(&app, &run_id, "Versão", 1, 1, 2, "Decidindo a versão da build...", true, None);
    }
    let version = compiles
        .then(|| reserve_run_version(&data_dir, &run_id, &mut run, &sink))
        .transpose();

    let notifier = if is_build_mode(&run.mode) {
        BuildNotifier::for_profile(&data_dir, &run.profile)
    } else {
        None
    };
    if let Some(n) = &notifier {
        let started = BuildNotification::started(
            &run_id,
            &run.profile,
            &format_version(&run.profile.version_config),
            &run.settings.author_display_name,
            run.settings.language.clone(),
        )
        .with_trigger(&run.trigger);
        report_notifications(&sink, &n.notify_blocking(&started));
    }

    let result = version.as_ref().map_err(String::clone).and_then(|version| {
        execute_inner(
            &app,
            &data_dir,
            &mut run,
            content,
            version.as_ref(),
            &timing,
            &sink,
            &control,
            &mut artifacts,
        )
    });
    let settle_version = |run: &PipelineRun, entry: &BuildHistoryEntry| {
        if let Ok(Some(version)) = &version {
            settle_run_version(&app, &data_dir, run, version, entry, &sink);
        }
    };
    let PipelineRun { profile, settings, .. } = &run;

    match &result {
        Ok(Some(entry)) => {
            let max_hist = settings.max_history_entries;
            let _ = append_history_entry(&data_dir, entry.clone(), max_hist);
            settle_version(&run, entry);
            if let Some(n) = &notifier {
                let cloud_link = if entry.status == BuildStatus::Success {
                    if let Some(first_upload) = entry.cloud_uploads.first() {
                        Some(crate::models::CloudLinkInfo {
                            provider: first_upload.provider,
                            provider_name: "Google Drive".to_string(),
                            url: first_upload.web_view_link.clone(),
                            display_label: format!(
                                "{} · {}",
                                first_upload.drive_name, first_upload.file_name
                            ),
                            relative_path: None,
                            match_scope: crate::models::CloudLinkMatchScope::Exact,
                        })
                    } else {
                        let copy_paths: Vec<&str> =
                            entry.copies.iter().map(|c| c.path.as_str()).collect();
                        let resolved = crate::cloud_links::resolve_build_cloud_link(
                            Some(&entry.output_path),
                            entry.zip_path.as_deref(),
                            Some(&profile.output_config.output_root_dir),
                            &copy_paths,
                            None,
                            true,
                        );
                        if let Some(ref info) = resolved {
                            sink.emit(
                                "notify",
                                "info",
                                &format!(
                                    "Link de nuvem detectado ({}): {}",
                                    info.provider_name, info.url
                                ),
                            );
                        }
                        resolved
                    }
                } else {
                    None
                };
                let finished = BuildNotification::finished(entry, settings.language.clone())
                    .with_release_notes(&profile.version_config.release_notes)
                    .with_cloud_link(cloud_link);
                report_notifications(&sink, &n.notify_blocking(&finished));
            }
            emit_progress(
                &app,
                &run_id,
                "Concluído",
                1,
                1,
                100,
                "Execução finalizada com sucesso!",
                false,
                Some("success"),
            );
        }
        Ok(None) => {
            emit_progress(
                &app,
                &run_id,
                "Concluído",
                1,
                1,
                100,
                "Ação concluída!",
                false,
                Some("success"),
            );
        }
        Err(err) => {
            let was_cancelled = control.cancelled.load(Ordering::SeqCst);
            sink.emit("pipeline", "error", err);
            if !was_cancelled {
                artifacts.hook_context.set("STATUS", "failed");
                artifacts.hook_context.set("ERROR", err.clone());
                let hook_runner = HookRunner::new(&profile.automation.hooks, &sink, &control);
                if let Err(hook_err) = hook_runner.run(HookStage::OnFailure, &artifacts.hook_context) {
                    sink.emit("hook", "warn", &hook_err);
                }
            }
            let status_str = if was_cancelled { "cancelled" } else { "failed" };
            emit_progress(
                &app,
                &run_id,
                if was_cancelled { "Cancelado" } else { "Erro" },
                1,
                1,
                100,
                err,
                false,
                Some(status_str),
            );

            if is_build_mode(&run.mode) {
                let status = if was_cancelled {
                    BuildStatus::Cancelled
                } else {
                    BuildStatus::Failed
                };
                let fail_entry =
                    artifacts.history_entry(&run_id, &run, &timing, status, Some(err.clone()));
                if let Some(n) = &notifier {
                    let finished = BuildNotification::finished(&fail_entry, settings.language.clone());
                    report_notifications(&sink, &n.notify_blocking(&finished));
                }
                if fail_entry.has_packaged_build() {
                    let author = settings.author_display_name.clone();
                    persist_post_build_versioning(&data_dir, &mut run.profile, &fail_entry, &author);
                }
                let _ = append_history_entry(&data_dir, fail_entry.clone(), run.settings.max_history_entries);
                settle_version(&run, &fail_entry);
            }
        }
    }

    result
}

fn is_build_mode(mode: &PipelineActionMode) -> bool {
    matches!(
        mode,
        PipelineActionMode::FullPipeline
            | PipelineActionMode::UnrealOnly
            | PipelineActionMode::SteamOnly
    )
}

fn report_notifications(sink: &LogSink, results: &[WebhookTestResult]) {
    for res in results {
        sink.emit("notify", if res.ok { "info" } else { "warn" }, &res.message);
    }
}

pub(crate) fn emit_stage_completed(
    app: &AppHandle,
    run_id: &str,
    stage: &str,
    stage_index: usize,
    total_stages: usize,
    message: &str,
) {
    let _ = app.emit(
        "pipeline-stage-completed",
        PipelineStageCompletedEvent {
            run_id: run_id.to_string(),
            stage: stage.to_string(),
            stage_index,
            total_stages,
            message: message.to_string(),
        },
    );
}

struct RunTiming {
    started_at: String,
    timer: Instant,
    log_file_path: PathBuf,
}

/// What the run has produced so far. A run that fails is recorded with it, so a finished package is never lost.
#[derive(Default)]
struct RunArtifacts {
    hook_context: HookContext,
    stages_executed: Vec<String>,
    git_branch: String,
    git_commit: String,
    git_commit_subject: String,
    engine_version: String,
    config_variant: Option<String>,
    output_dir: Option<PathBuf>,
    size_bytes: u64,
    /// Starts with what earlier runs already did, when the run works with a package made before.
    deliveries: PackageDeliveries,
    source_entry_id: Option<String>,
    replaces_older_build: bool,
    steam: SteamDelivery,
}

#[derive(Default)]
struct SteamDelivery {
    target_branch: Option<String>,
    uploaded: bool,
    build_id: Option<String>,
    live: Option<SteamLiveStatus>,
}

impl RunArtifacts {
    /// Points the record to the files of a build made earlier.
    fn record_package(&mut self, build: &PackagedBuild, source_entry: Option<&BuildHistoryEntry>) {
        match build.storage {
            PackageStorage::Folder => self.output_dir = Some(PathBuf::from(&build.location)),
            PackageStorage::Zip => self.deliveries.zip_path = Some(build.location.clone()),
            PackageStorage::Drive => {}
        }
        self.config_variant = build.config_variant.clone();
        self.size_bytes = build.size_bytes;
        if let Some(entry) = source_entry {
            self.source_entry_id = Some(entry.id.clone());
            self.engine_version = entry.engine_version.clone();
        }
    }

    /// Removes what the project does not want to keep on disk. A build made earlier is only removed when
    /// this run finishes its click or when it was waiting in the temporary folder for a new upload.
    fn clean_local_files(&mut self, run: &PipelineRun, sink: &LogSink) {
        let cfg = &run.profile.output_config;
        let Some(folder) = self.output_dir.clone() else {
            return;
        };
        let zip_path = self.deliveries.zip_path.as_deref().map(PathBuf::from);
        let owns_build = self.stages_executed.iter().any(|stage| stage == UNREAL_STAGE)
            || run.delivers_finished_build()
            || (run.mode == PipelineActionMode::SteamOnly
                && (run.source == Some(BuildSource::Batch)
                    || folder.starts_with(resolve_auto_cloud_staging_root())));

        if owns_build && !self.deliveries.cloud_uploads.is_empty() && cfg.cloud_target.delete_local_after_upload {
            cleanup_local_artifacts_after_cloud_upload(cfg, &folder, zip_path.as_deref(), |l, m| {
                sink.emit("cloud", l, m)
            });
        } else if owns_build || run.mode == PipelineActionMode::ZipOnly {
            let removed =
                cleanup_folder_after_zip(cfg, &folder, zip_path.as_deref(), |l, m| sink.emit("zip", l, m));
            let zip_size = zip_path
                .and_then(|zip| std::fs::metadata(zip).ok())
                .map(|meta| meta.len())
                .unwrap_or(0);
            if removed && zip_size > 0 {
                self.size_bytes = zip_size;
            }
        }
    }

    fn history_entry(
        &self,
        run_id: &str,
        run: &PipelineRun,
        timing: &RunTiming,
        status: BuildStatus,
        error_message: Option<String>,
    ) -> BuildHistoryEntry {
        let PipelineRun { profile, settings, .. } = run;
        let output_dir = self.output_dir.as_deref();
        let stages_executed = if self.stages_executed.is_empty() {
            vec![format!("{:?}", run.mode)]
        } else {
            self.stages_executed.clone()
        };
        let or_else = |value: &str, fallback: String| {
            if value.is_empty() { fallback } else { value.to_string() }
        };
        BuildHistoryEntry {
            id: run_id.to_string(),
            profile_id: profile.id.clone(),
            profile_name: profile.name.clone(),
            project_name: Path::new(&profile.uproject_path)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or(&profile.name)
                .to_string(),
            started_at: timing.started_at.clone(),
            finished_at: Utc::now().to_rfc3339(),
            duration_secs: timing.timer.elapsed().as_secs_f64(),
            author: settings.author_display_name.clone(),
            git_branch: or_else(
                &self.git_branch,
                profile.git_config.chosen_branch().unwrap_or("default").to_string(),
            ),
            git_commit: or_else(
                &self.git_commit,
                profile.git_config.target_commit.clone().unwrap_or_default(),
            ),
            git_commit_subject: self.git_commit_subject.clone(),
            version: format_version(&profile.version_config),
            build_number: profile.version_config.build_number,
            engine_version: or_else(
                &self.engine_version,
                profile.engine_id_override.clone().unwrap_or_default(),
            ),
            platform: profile.unreal_config.platform.clone(),
            configuration: profile.unreal_config.configuration.as_str().to_string(),
            output_path: output_dir
                .map(|dir| dir.to_string_lossy().to_string())
                .unwrap_or_default(),
            zip_path: self.deliveries.zip_path.clone(),
            output_size_bytes: match output_dir {
                Some(dir) if self.size_bytes == 0 => dir_size_bytes(dir),
                _ => self.size_bytes,
            },
            steam_uploaded: self.steam.uploaded,
            steam_app_id: self.steam.uploaded.then(|| profile.steam_config.app_id.clone()),
            steam_build_id: self.steam.build_id.clone(),
            steam_branch: self
                .steam
                .target_branch
                .clone()
                .filter(|_| self.steam.live == Some(SteamLiveStatus::Live)),
            steam_preview: profile.steam_config.preview_only,
            stages_executed,
            status,
            error_message,
            log_file_path: timing.log_file_path.to_string_lossy().to_string(),
            pinned: false,
            maps_used: profile.unreal_config.selected_maps.clone(),
            trigger: run.trigger.clone(),
            config_variant: self.config_variant.clone(),
            copies: self.deliveries.copies.clone(),
            cloud_uploads: self.deliveries.cloud_uploads.clone(),
            batch: run.batch.as_ref().map(BuildBatch::info),
            steam_target_branch: self.steam.target_branch.clone(),
            steam_live: self.steam.live,
            source_entry_id: self.source_entry_id.clone(),
            request: Some(run.request()),
        }
    }
}

fn render_tag_name(pattern: &str, version: &str, build: u32, branch: &str, project: &str) -> String {
    pattern
        .replace("{version}", version)
        .replace("{build}", &build.to_string())
        .replace("{branch}", &branch.replace('/', "-"))
        .replace("{project}", project)
        .replace("{date}", &chrono::Local::now().format("%Y%m%d").to_string())
}

fn run_blocking_preflight(
    data_dir: &Path,
    run: &PipelineRun,
    upload_content: Option<&Result<UploadContent, String>>,
    sink: &LogSink,
) -> Result<(), String> {
    let PipelineRun { profile, settings, mode, .. } = run;
    let secrets = get_profile_secrets(data_dir, &profile.id).unwrap_or_default();
    let report = run_preflight(&PreflightInput {
        data_dir,
        profile,
        settings,
        mode,
        secrets: &secrets,
        upload_content,
    });
    for check in &report.checks {
        let level = match check.status {
            PreflightStatus::Ok => continue,
            PreflightStatus::Warn => "warn",
            PreflightStatus::Error => "error",
        };
        sink.emit("preflight", level, &format!("{}: {}", check.title, check.detail));
    }
    if report.has_errors {
        return Err(format!("Verificação pré-voo falhou. {}", format_blocking_errors(&report)));
    }
    sink.emit("preflight", "success", "Verificação pré-voo concluída.");
    Ok(())
}

struct IniBackup {
    path: PathBuf,
    original: String,
}

/// Puts back the version written to `DefaultGame.ini`, also when the run fails halfway.
struct IniRestorer<'a> {
    sink: &'a LogSink,
    backup: Option<IniBackup>,
}

impl<'a> IniRestorer<'a> {
    fn new(sink: &'a LogSink) -> Self {
        Self { sink, backup: None }
    }

    fn track(&mut self, path: PathBuf, original: String) {
        if self.backup.is_none() {
            self.backup = Some(IniBackup { path, original });
        }
    }

    fn restore_now(&mut self) {
        if let Some(backup) = self.backup.take() {
            match std::fs::write(&backup.path, backup.original) {
                Ok(_) => self.sink.emit(
                    "git",
                    "info",
                    "DefaultGame.ini restaurado ao conteúdo original após a build.",
                ),
                Err(e) => self.sink.emit(
                    "git",
                    "warn",
                    &format!("Não foi possível restaurar {}: {e}", backup.path.display()),
                ),
            }
        }
    }
}

impl Drop for IniRestorer<'_> {
    fn drop(&mut self) {
        self.restore_now();
    }
}

struct GitStageObserver<'a> {
    sink: &'a LogSink,
    control: &'a ActiveRunControl,
}

impl SyncObserver for GitStageObserver<'_> {
    fn log(&mut self, level: &str, message: &str) {
        self.sink.emit("git", level, message);
    }

    fn is_cancelled(&self) -> bool {
        self.control.cancelled.load(Ordering::SeqCst)
    }
}

fn apply_selected_config_variant(
    data_dir: &Path,
    profile: &BuildProfile,
    project_dir: &Path,
    run_id: &str,
    sink: &LogSink,
) -> Result<Option<ConfigVariantSession>, String> {
    let Some(name) = profile.unreal_config.selected_config_variant() else {
        return Ok(None);
    };
    let log = |level: &str, message: &str| sink.emit("config", level, message);
    let root = backup_root(data_dir);
    recover_interrupted_sessions(&root, &log);

    let registry = OverlayRegistry::default();
    let variant = find_config_variant(project_dir, name, &registry)?;
    if variant.files.is_empty() {
        sink.emit(
            "config",
            "warn",
            &format!("A Variant '{}' não tem arquivos .ini; a build usará as configs base.", variant.name),
        );
    }
    for ignored in &variant.ignored_files {
        sink.emit("config", "warn", &format!("Variant '{}': arquivo ignorado {ignored}", variant.name));
    }
    sink.emit(
        "config",
        "stage",
        &format!(
            "Aplicando Variant de config '{}' ({} arquivo(s)) sobre as configs do projeto...",
            variant.display_name,
            variant.files.len()
        ),
    );
    let session = ConfigVariantApplier::new(&registry).apply(project_dir, &variant, &root.join(run_id), &log)?;
    Ok(Some(session))
}

fn restore_config_variant(session: Option<ConfigVariantSession>, sink: &LogSink) {
    if let Some(mut session) = session {
        if let Err(err) = session.restore(&|level, message| sink.emit("config", level, message)) {
            sink.emit("config", "error", &err);
        }
    }
}

fn persist_post_build_versioning(
    data_dir: &Path,
    profile: &mut BuildProfile,
    entry: &BuildHistoryEntry,
    author: &str,
) {
    let mut latest = get_profile(data_dir, &profile.id).unwrap_or_else(|_| profile.clone());
    crate::versioning::record_build_in_ledger(&mut latest.version_config, entry, author);
    if let Ok(saved) = save_profile(data_dir, latest) {
        *profile = saved;
    } else {
        crate::versioning::record_build_in_ledger(&mut profile.version_config, entry, author);
    }
}

const PACKAGE_STAGE: &str = "Preparar Build";

/// Puts the files of a build made earlier on disk, downloading and extracting them when needed.
fn open_package(
    app: &AppHandle,
    data_dir: &Path,
    run: &PipelineRun,
    build: &PackagedBuild,
    total_stages: usize,
    sink: &LogSink,
    control: &ActiveRunControl,
) -> Result<PreparedPackage, String> {
    let identity = format!("{} · {}", build.version, build.configuration);
    if run.mode == PipelineActionMode::ZipOnly && build.storage != PackageStorage::Folder {
        return Err(format!("A build {identity} já está em .zip: {}", build.location));
    }
    sink.emit("output", "info", &format!("Build escolhida: {identity} ({})", build.location));

    let is_cancelled = || control.cancelled.load(Ordering::SeqCst);
    let staging_dir = package_staging_root().join(control.run_id.chars().take(8).collect::<String>());
    let mut logged_step: Option<PrepareStep> = None;
    prepare_package(
        build,
        &staging_dir,
        &mut |target, on_percent| {
            let file_id = drive_file_id(data_dir, build)
                .ok_or_else(|| format!("A build {identity} não está mais no Google Drive."))?;
            download_build_archive(
                data_dir,
                &run.profile,
                &run.settings,
                &file_id,
                target,
                &mut |done, total| on_percent((done * 100 / total.max(1)).min(100) as u8),
                &is_cancelled,
            )
        },
        &mut |step, percent| {
            let (label, start, span) = match step {
                PrepareStep::Downloading => ("Baixando a build do Google Drive", 5.0, 45.0),
                PrepareStep::Extracting => ("Extraindo a build", 50.0, 30.0),
            };
            if logged_step != Some(step) {
                logged_step = Some(step);
                sink.emit("output", "info", &format!("{label}..."));
            }
            emit_progress(
                app,
                &control.run_id,
                PACKAGE_STAGE,
                1,
                total_stages,
                (start + f64::from(percent) * span / 100.0) as u8,
                &format!("{label}: {percent}%"),
                true,
                None,
            );
        },
        &is_cancelled,
    )
}

fn drive_file_id(data_dir: &Path, build: &PackagedBuild) -> Option<String> {
    if let BuildSource::Drive { file_id, .. } = &build.source {
        return Some(file_id.clone());
    }
    let history = load_history(data_dir).ok()?;
    deliveries_of(entry_id_of(build)?, &history, &|path| path.exists())
        .cloud_uploads
        .into_iter()
        .next()
        .map(|upload| upload.file_id)
}

/// Puts an uploaded build on the default branch when Steam allows it from here. A refusal never undoes the upload.
fn release_uploaded_build(
    data_dir: &Path,
    profile: &BuildProfile,
    sdk: &SteamSdkInfo,
    secrets: &ProfileSecrets,
    build_id: Option<&str>,
    description: &str,
    sink: &LogSink,
) -> SteamLiveStatus {
    let page = profile.steam_config.builds_page_url();
    let released = match build_id {
        Some(build_id) => steam_live::release_with_saved_key(
            data_dir,
            sdk,
            secrets,
            DefaultBranchRelease {
                app_id: &profile.steam_config.app_id,
                build_id,
                description,
            },
        ),
        None => Ok(None),
    };
    let build_label = build_id.unwrap_or("nova");
    match released {
        Ok(None) => {
            sink.emit(
                "steam",
                "warn",
                &format!(
                    "A build {build_label} foi enviada, mas a Steam só deixa publicar na default pelo site ou com a chave de publicação. Publique em {page}"
                ),
            );
            SteamLiveStatus::Manual
        }
        Ok(Some(SteamLiveStatus::AwaitingConfirmation)) => {
            sink.emit(
                "steam",
                "warn",
                "A Steam pediu a confirmação no celular da conta. A build entra na default quando você confirmar.",
            );
            SteamLiveStatus::AwaitingConfirmation
        }
        Ok(Some(status)) => {
            sink.emit("steam", "success", &format!("Build {build_label} publicada na default."));
            status
        }
        Err(error) => {
            sink.emit("steam", "error", &format!("{error} Publique em {page}"));
            SteamLiveStatus::Failed
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn execute_inner(
    app: &AppHandle,
    data_dir: &Path,
    run: &mut PipelineRun,
    upload_content: Option<Result<UploadContent, String>>,
    version: Option<&RunVersion>,
    timing: &RunTiming,
    sink: &LogSink,
    control: &ActiveRunControl,
    artifacts: &mut RunArtifacts,
) -> Result<Option<BuildHistoryEntry>, String> {
    let run_id = &control.run_id;
    let PipelineRun { profile, settings, mode, .. } = &*run;
    control.set_environment(profile.automation.enabled_environment());
    if profile.automation.run_preflight && *mode != PipelineActionMode::SteamLoginTest {
        run_blocking_preflight(data_dir, run, upload_content.as_ref(), sink)?;
    }
    let upload_content = upload_content.transpose()?;

    // Quick Steam Login Test doesn't even require uproject
    if *mode == PipelineActionMode::SteamLoginTest {
        emit_progress(app, run_id, "Steam Auth", 1, 1, 20, "Conectando a conta Steam...", true, None);
        let sdk = inspect_steam_sdk(profile.steam_config.sdk_path(&settings.default_steam_sdk_path));
        let secrets = get_profile_secrets(data_dir, &profile.id)?;
        run_steampipe_upload(
            app,
            &sdk,
            &profile.steam_config,
            &secrets,
            &profile.id,
            "Steam Login Test",
            None,
            &profile.unreal_config.platform,
            &profile.unreal_config.server_platform,
            true,
            sink,
            control,
        )?;
        sink.emit("steam", "success", "Conta Steam conectada. Os próximos envios usam esta sessão.");
        return Ok(None);
    }

    let orig_uproject = PathBuf::from(profile.uproject_path.trim());
    if profile.uproject_path.trim().is_empty() || !orig_uproject.exists() {
        return Err("Arquivo .uproject não selecionado ou não encontrado neste projeto.".to_string());
    }

    let inspection = inspect_uproject(&profile.uproject_path)?;
    let engines = discover_unreal_engines(&settings.custom_engines);

    let mut plan = PipelinePlan::for_run(mode, profile, run.source.as_ref());
    if run.delivers_finished_build() {
        plan = plan.without_finished(&artifacts.deliveries);
    }
    if *mode != PipelineActionMode::GitOnly
        && builds_without_repository(&profile.git_config, Path::new(&inspection.project_dir))
    {
        plan.run_git = false;
    }
    let (run_git, run_unreal, run_zip, run_steam) =
        (plan.run_git, plan.run_unreal, plan.run_zip, plan.run_steam);
    if run_steam {
        let target_branch = profile.steam_config.set_live_branch.trim();
        artifacts.steam.target_branch = (!target_branch.is_empty()).then(|| target_branch.to_string());
    }
    let hook_definitions = profile.automation.hooks.clone();
    let hooks = HookRunner::new(&hook_definitions, sink, control);

    // Quick dev actions: Compile C++ or Generate Project Files
    if *mode == PipelineActionMode::GenerateProjectFiles || *mode == PipelineActionMode::CompileCpp {
        let engine = resolve_engine_for_project(
            &engines,
            profile.engine_id_override.as_deref(),
            &inspection.engine_association,
        )
        .ok_or_else(|| engine_not_found_message(&inspection.engine_association))?;
        if let Some(warn) = check_engine_version_warning(engine, &inspection.engine_association) {
            sink.emit("unreal", "warn", &warn);
        }

        if *mode == PipelineActionMode::GenerateProjectFiles {
            emit_progress(app, run_id, "Generate Project Files", 1, 1, 25, "Gerando arquivos de projeto C++...", true, None);
            let cmd = build_generate_project_files_cmd(
                Path::new(&engine.install_dir),
                &orig_uproject,
                None,
            );
            let code = run_streaming_cmd_line(&cmd, Some(Path::new(&inspection.project_dir)), "unreal", sink, control)?;
            if code != 0 {
                return Err(format!("GenerateProjectFiles falhou com código {code}"));
            }
            sink.emit("unreal", "success", "Arquivos de projeto C++ gerados com sucesso!");
            return Ok(None);
        } else {
            emit_progress(app, run_id, "Compile C++", 1, 1, 25, "Compilando projeto C++ (Editor)...", true, None);
            let editor_target = inspection
                .targets
                .iter()
                .find(|t| t.target_type == "Editor")
                .map(|t| t.name.clone())
                .unwrap_or_else(|| format!("{}Editor", inspection.project_name));
            let cmd = build_compile_cpp_cmd(
                Path::new(&engine.install_dir),
                &orig_uproject,
                &editor_target,
                "Win64",
                "Development",
            );
            let code = run_streaming_cmd_line(&cmd, Some(Path::new(&inspection.project_dir)), "unreal", sink, control)?;
            if code != 0 {
                return Err(format!("Compilação C++ falhou com código {code}"));
            }
            sink.emit("unreal", "success", "Compilação C++ concluída com sucesso!");
            return Ok(None);
        }
    }

    let total_stages = plan.total_stages();
    let mut stage_idx = 0usize;

    // Point to the build copy when the chosen branch is not the open one.
    let mut active_project_dir = PathBuf::from(&inspection.project_dir);
    let mut active_uproject = orig_uproject.clone();
    let mut branch_label = profile.git_config.chosen_branch().unwrap_or_default().to_string();
    let mut commit_hash = String::new();
    let mut short_commit = String::new();
    let mut commit_subject = String::new();
    let mut ini_restorer = IniRestorer::new(sink);

    {
        let ctx = &mut artifacts.hook_context;
        ctx.set("PROFILE_NAME", profile.name.clone());
        ctx.set("PROJECT_NAME", inspection.project_name.clone());
        ctx.set("PROJECT_DIR", inspection.project_dir.clone());
        ctx.set("UPROJECT", profile.uproject_path.clone());
        ctx.set("PLATFORM", profile.unreal_config.platform.clone());
        ctx.set("CONFIG", profile.unreal_config.configuration.as_str());
        ctx.set("BUILD_NUMBER", profile.version_config.build_number.to_string());
        ctx.set("VERSION", format_version(&profile.version_config));
        ctx.set("MODE", format!("{:?}", mode));
        ctx.set(
            "CONFIG_VARIANT",
            profile.unreal_config.selected_config_variant().unwrap_or_default(),
        );
    }

    // 1. GIT SYNC
    if run_git {
        hooks.run(HookStage::BeforeGit, &artifacts.hook_context)?;
        stage_idx += 1;
        emit_progress(
            app,
            run_id,
            "Git Sync",
            stage_idx,
            total_stages,
            10,
            "Sincronizando repositório GitHub...",
            true,
            None,
        );
        let pat = get_github_pat(data_dir).unwrap_or_default();
        let ws = sync_repository_for_build(
            &BuildSourceRequest {
                uproject_path: &orig_uproject,
                config: &profile.git_config,
                build_copy: BuildCopyLocation::for_profile(profile, settings),
                pat: (!pat.trim().is_empty()).then_some(pat.as_str()),
                pinned_commit: run.batch.as_ref().and_then(|batch| batch.commit.as_deref()),
            },
            &mut GitStageObserver { sink, control },
        )?;
        active_project_dir = ws.active_project_dir;
        active_uproject = ws.active_uproject_path;
        branch_label = ws.branch_label;
        commit_hash = ws.commit_hash;
        short_commit = ws.short_commit;
        commit_subject = ws.commit_subject;
        if let Some(batch) = &run.batch {
            pin_batch_commit(app, batch, &commit_hash);
        }
        artifacts.stages_executed.push("Git Sync".to_string());
        {
            let ctx = &mut artifacts.hook_context;
            ctx.set("PROJECT_DIR", active_project_dir.to_string_lossy().to_string());
            ctx.set("UPROJECT", active_uproject.to_string_lossy().to_string());
            ctx.set("BRANCH", branch_label.clone());
            ctx.set("COMMIT", commit_hash.clone());
            ctx.set("SHORT_COMMIT", short_commit.clone());
        }

        if *mode == PipelineActionMode::GitOnly {
            hooks.run(HookStage::AfterGit, &artifacts.hook_context)?;
            return Ok(None);
        }
        hooks.run(HookStage::AfterGit, &artifacts.hook_context)?;
        if total_stages > 1 {
            emit_stage_completed(
                app,
                run_id,
                "Git Sync",
                stage_idx,
                total_stages,
                "Repositório Git sincronizado.",
            );
        }
    } else if let Ok(git_st) = inspect_git_repo(Path::new(&inspection.project_dir)) {
        if git_st.is_git_repo {
            branch_label = git_st
                .current_branch
                .filter(|b| !b.is_empty())
                .or((!git_st.default_branch.is_empty()).then_some(git_st.default_branch))
                .unwrap_or(branch_label);
            commit_hash = git_st.current_commit.unwrap_or_default();
            short_commit = git_st.current_short_commit.unwrap_or_default();
        }
    }
    if let Some(UploadContent::Package(build)) = &upload_content {
        branch_label = build.git_branch.clone();
        commit_hash = build.git_commit.clone();
        short_commit = short_sha(&build.git_commit);
        commit_subject = build.git_commit_subject.clone();
        let ctx = &mut artifacts.hook_context;
        ctx.set("BRANCH", branch_label.clone());
        ctx.set("COMMIT", commit_hash.clone());
        ctx.set("SHORT_COMMIT", short_commit.clone());
        if let Some(zip_path) = &artifacts.deliveries.zip_path {
            ctx.set("ZIP_PATH", zip_path.clone());
        }
        if let Some(upload) = artifacts.deliveries.cloud_uploads.first() {
            ctx.set("CLOUD_LINK", upload.web_view_link.clone());
        }
    }
    if branch_label.trim().is_empty() {
        branch_label = "local".to_string();
    }
    artifacts.git_branch = branch_label.clone();
    artifacts.git_commit = commit_hash.clone();
    artifacts.git_commit_subject = commit_subject;

    // Versioning
    let version_parts = VersionParts::from_config(&profile.version_config);
    let version_str = version_parts.full();
    let steam_desc = format_steam_description(
        &profile.version_config,
        &inspection.project_name,
        &branch_label,
        if short_commit.is_empty() { "local" } else { &short_commit },
        profile.unreal_config.configuration.as_str(),
    );

    // Output directory resolution
    let effective_commit = if short_commit.is_empty() {
        "local"
    } else {
        short_commit.as_str()
    };
    let out_ctx = OutputRenderContext::for_profile(
        profile,
        &inspection.project_name,
        &version_parts,
        &branch_label,
        effective_commit,
    );
    let resolved_layout = resolve_output_layout(&profile.output_config, &out_ctx);
    if crate::cloud_storage::uses_auto_cloud_staging(&profile.output_config) {
        sink.emit(
            "output",
            "info",
            &format!(
                "Staging temporário automático ativo: empacotando em {} e removendo ao final da pipeline.",
                resolved_layout.output_dir.display()
            ),
        );
    }
    let package = match &upload_content {
        Some(UploadContent::Package(build)) => {
            Some(open_package(app, data_dir, run, build, total_stages, sink, control)?)
        }
        Some(UploadContent::FixedFolders) if *mode == PipelineActionMode::ZipOnly => {
            return Err("Escolha a pasta da build que vai virar .zip.".to_string());
        }
        _ => None,
    };
    let (output_dir, group_dir_opt, zip_path) = match &package {
        Some(package) => {
            let group_dir = existing_group_dir(&resolved_layout.root_dir, &package.dir);
            let zip_path = resolve_zip_path_for_output(
                &profile.output_config,
                &out_ctx,
                &package.dir,
                group_dir.as_deref(),
            );
            (package.dir.clone(), group_dir, zip_path)
        }
        None => (resolved_layout.output_dir, resolved_layout.group_dir, resolved_layout.zip_path),
    };

    if artifacts.engine_version.is_empty() {
        artifacts.engine_version = inspection.engine_association.clone();
    }

    artifacts.hook_context.set("OUTPUT_DIR", output_dir.to_string_lossy().to_string());
    if let Some(gd) = &group_dir_opt {
        artifacts
            .hook_context
            .set("OUTPUT_GROUP_DIR", gd.to_string_lossy().to_string());
    }

    // 2. UNREAL BUILD / COOK / PACKAGE
    if run_unreal {
        hooks.run(HookStage::BeforeUnreal, &artifacts.hook_context)?;
        stage_idx += 1;
        emit_progress(
            app,
            run_id,
            "Unreal Build",
            stage_idx,
            total_stages,
            35,
            "Executando Unreal Automation Tool (BuildCookRun)...",
            true,
            None,
        );

        let engine = resolve_engine_for_project(
            &engines,
            profile.engine_id_override.as_deref(),
            &inspection.engine_association,
        )
        .ok_or_else(|| engine_not_found_message(&inspection.engine_association))?;

        artifacts.engine_version = engine.version.clone();
        sink.emit(
            "unreal",
            "info",
            &format!("Engine selecionada: {} ({})", engine.name, engine.install_dir),
        );
        if let Some(warn) = check_engine_version_warning(engine, &inspection.engine_association) {
            sink.emit("unreal", "warn", &warn);
        }

        if profile.version_config.sync_to_default_game_ini {
            let ini_path = active_project_dir.join("Config").join("DefaultGame.ini");
            if run_git {
                if let Ok(original) = std::fs::read_to_string(&ini_path) {
                    ini_restorer.track(ini_path, original);
                }
            }
            match update_default_game_ini_version(&active_project_dir, &version_str) {
                Ok(true) => sink.emit(
                    "unreal",
                    "info",
                    &format!("DefaultGame.ini atualizado: ProjectVersion={version_str}"),
                ),
                Ok(false) => {}
                Err(e) => sink.emit("unreal", "warn", &e),
            }
        }

        let variant_session =
            apply_selected_config_variant(data_dir, profile, &active_project_dir, run_id, sink)?;
        artifacts.config_variant = variant_session
            .as_ref()
            .map(|session| session.variant_name().to_string());

        artifacts.output_dir = Some(output_dir.clone());
        // Apply retention policy BEFORE or AFTER? Better: apply ReplacePrevious before if fixed name, or keep_last_n after!
        if !profile.unreal_config.incremental_cook && !profile.unreal_config.no_clean_stage {
            std::fs::create_dir_all(&output_dir)
                .map_err(|e| format!("Erro criando pasta de output {}: {e}", output_dir.display()))?;
        } else {
            let _ = std::fs::create_dir_all(&output_dir);
        }

        let client_cmd = build_uat_command_string(
            Path::new(&engine.install_dir),
            &active_uproject,
            &profile.unreal_config,
            &output_dir,
            false,
        );
        sink.emit("unreal", "stage", "Iniciando BuildCookRun (Client/Game)...");
        let code = run_streaming_cmd_line(
            &client_cmd,
            Some(&active_project_dir),
            "unreal",
            sink,
            control,
        )?;
        if code != 0 {
            return Err(format!("Unreal BuildCookRun (Client/Game) falhou com código {code}."));
        }
        sink.emit("unreal", "success", "Build Client/Game concluída com sucesso!");

        // Optional Dedicated Server build pass
        if profile.unreal_config.build_server_also {
            sink.emit("unreal", "stage", "Iniciando BuildCookRun (Dedicated Server)...");
            let server_cmd = build_uat_command_string(
                Path::new(&engine.install_dir),
                &active_uproject,
                &profile.unreal_config,
                &output_dir,
                true,
            );
            let srv_code = run_streaming_cmd_line(
                &server_cmd,
                Some(&active_project_dir),
                "unreal",
                sink,
                control,
            )?;
            if srv_code != 0 {
                return Err(format!(
                    "Unreal BuildCookRun (Dedicated Server) falhou com código {srv_code}."
                ));
            }
            sink.emit("unreal", "success", "Build Dedicated Server concluída com sucesso!");
        }
        restore_config_variant(variant_session, sink);

        // A build its own hook rejected, such as a failed signing, is not ready to be sent anywhere.
        hooks.run(HookStage::AfterUnreal, &artifacts.hook_context)?;
        artifacts.stages_executed.push(UNREAL_STAGE.to_string());
        if total_stages > 1 && stage_idx < total_stages {
            emit_stage_completed(
                app,
                run_id,
                "Unreal Build",
                stage_idx,
                total_stages,
                "Build da Unreal Engine concluída.",
            );
        }

        // Enforce disk retention policy after successful build
        if let Ok(history) = load_history(data_dir) {
            enforce_retention_policy(
                &profile.output_config,
                &output_dir,
                RetentionScope {
                    profile_id: &profile.id,
                    configuration: profile.unreal_config.configuration.as_str(),
                    platform: &profile.unreal_config.platform,
                },
                &history,
                |l, m| sink.emit("output", l, m),
            );
        }
    }

    ini_restorer.restore_now();

    // 3. OPTIONAL ZIP COMPRESSION
    if run_zip {
        stage_idx += 1;
        emit_progress(
            app,
            run_id,
            "Compactação ZIP",
            stage_idx,
            total_stages,
            72,
            "Compactando build em .zip...",
            true,
            None,
        );
        compress_folder_to_zip(&output_dir, &zip_path, |l, m| sink.emit("zip", l, m))?;
        artifacts.deliveries.zip_path = Some(zip_path.to_string_lossy().to_string());
        artifacts.hook_context.set("ZIP_PATH", zip_path.to_string_lossy().to_string());
        artifacts.stages_executed.push("ZIP".to_string());
        hooks.run(HookStage::AfterZip, &artifacts.hook_context)?;
        if total_stages > 1 && stage_idx < total_stages {
            emit_stage_completed(
                app,
                run_id,
                "ZIP",
                stage_idx,
                total_stages,
                "Arquivo .zip gerado com sucesso.",
            );
        }
    }

    if plan.run_copy {
        stage_idx += 1;
        emit_progress(
            app,
            run_id,
            "Destinos",
            stage_idx,
            total_stages,
            80,
            "Copiando build para os destinos...",
            true,
            None,
        );
        artifacts.deliveries.copies = storage_targets::run_copy_stage(
            data_dir,
            profile,
            settings,
            &resolved_layout.root_dir,
            &output_dir,
            artifacts.deliveries.zip_path.as_deref().map(Path::new),
            |l, m| sink.emit("copy", l, m),
        );
        artifacts.stages_executed.push("Destinos".to_string());
        if total_stages > 1 && stage_idx < total_stages {
            emit_stage_completed(
                app,
                run_id,
                "Destinos",
                stage_idx,
                total_stages,
                "Cópias para os destinos concluídas.",
            );
        }
    }

    // 3.5 DIRECT CLOUD UPLOAD (Google Drive / Workspace)
    if plan.run_cloud_upload {
        stage_idx += 1;
        emit_progress(
            app,
            run_id,
            "Upload Nuvem",
            stage_idx,
            total_stages,
            82,
            "Preparando envio direto para Google Drive...",
            true,
            None,
        );
        match crate::cloud_storage::run_cloud_upload_stage(
            data_dir,
            profile,
            settings,
            &resolved_layout.root_dir,
            group_dir_opt.as_deref(),
            &output_dir,
            artifacts.deliveries.zip_path.as_deref().map(Path::new),
            &zip_path,
            artifacts.replaces_older_build || version.is_some_and(|version| version.replaces_build),
            |l, m| sink.emit("cloud", l, m),
            |pct, msg| {
                let scaled = 82 + ((pct as f64 / 100.0) * 14.0).round() as u8;
                emit_progress(
                    app,
                    run_id,
                    "Upload Nuvem",
                    stage_idx,
                    total_stages,
                    scaled.min(96),
                    &msg,
                    true,
                    None,
                );
            },
        ) {
            Ok(rec) => {
                artifacts
                    .hook_context
                    .set("CLOUD_LINK", rec.web_view_link.clone());
                artifacts.deliveries.cloud_uploads.push(rec);
                artifacts.stages_executed.push("Google Drive".to_string());
                if total_stages > 1 && stage_idx < total_stages {
                    emit_stage_completed(
                        app,
                        run_id,
                        "Upload Nuvem",
                        stage_idx,
                        total_stages,
                        "Build enviada ao Google Drive com sucesso.",
                    );
                }
            }
            Err(err) => {
                return Err(format!("Falha enviando build para Google Drive: {err}"));
            }
        }
    }

    // 4. STEAMPIPE UPLOAD
    if run_steam {
        let steam_config = &profile.steam_config;
        hooks.run(HookStage::BeforeSteam, &artifacts.hook_context)?;
        stage_idx += 1;
        emit_progress(
            app,
            run_id,
            STEAM_STAGE,
            stage_idx,
            total_stages,
            85,
            "Enviando depots para Steamworks (SteamPipe)...",
            true,
            None,
        );
        let sdk = inspect_steam_sdk(steam_config.sdk_path(&settings.default_steam_sdk_path));
        let secrets = get_profile_secrets(data_dir, &profile.id)?;
        artifacts.steam.build_id = run_steampipe_upload(
            app,
            &sdk,
            steam_config,
            &secrets,
            &profile.id,
            &steam_desc,
            output_dir.exists().then_some(output_dir.as_path()),
            &profile.unreal_config.platform,
            &profile.unreal_config.server_platform,
            false,
            sink,
            control,
        )?;
        artifacts.steam.uploaded = true;
        artifacts.stages_executed.push(STEAM_STAGE.to_string());
        sink.emit("steam", "success", "Pipeline SteamPipe finalizada com sucesso!");
        if !steam_config.preview_only {
            let build_id = artifacts.steam.build_id.as_deref();
            if steam_config.auto_live_branch().is_some() {
                artifacts.steam.live = Some(SteamLiveStatus::Live);
            } else if steam_config.targets_default_branch() {
                emit_progress(
                    app,
                    run_id,
                    STEAM_STAGE,
                    stage_idx,
                    total_stages,
                    97,
                    "Colocando a build na default da Steam...",
                    true,
                    None,
                );
                let status =
                    release_uploaded_build(data_dir, profile, &sdk, &secrets, build_id, &steam_desc, sink);
                artifacts.steam.live = Some(status);
            } else {
                sink.emit(
                    "steam",
                    "info",
                    &format!(
                        "A build {} foi enviada sem ativar nenhuma branch. Para colocá-la em uma, abra {}",
                        build_id.unwrap_or("nova"),
                        steam_config.builds_page_url()
                    ),
                );
            }
        }
        artifacts
            .hook_context
            .set("STEAM_BUILD_ID", artifacts.steam.build_id.clone().unwrap_or_default());
        hooks.run(HookStage::AfterSteam, &artifacts.hook_context)?;
    }

    let used_build_number = profile.version_config.build_number;

    let finishes_build =
        run_git || (run.delivers_finished_build() && profile.git_config.enabled_in_pipeline);
    if finishes_build && profile.git_config.tag_on_success && !commit_hash.is_empty() {
        let tag_name = render_tag_name(
            &profile.git_config.tag_pattern,
            &version_str,
            used_build_number,
            &branch_label,
            &inspection.project_name,
        );
        let pat = get_github_pat(data_dir).unwrap_or_default();
        if let Err(e) = create_build_tag(
            &PathBuf::from(&inspection.project_dir),
            &tag_name,
            &commit_hash,
            &format!("Unreal Build Studio: {version_str} (Build #{used_build_number})"),
            profile.git_config.push_tag,
            if pat.trim().is_empty() { None } else { Some(pat.as_str()) },
            |lvl, msg| sink.emit("git", lvl, msg),
        ) {
            sink.emit("git", "warn", &e);
        }
    }

    artifacts.hook_context.set("STATUS", "success");
    hooks.run(HookStage::OnSuccess, &artifacts.hook_context)?;

    if package.is_none() {
        artifacts.output_dir = Some(output_dir.clone());
    }
    artifacts.size_bytes = dir_size_bytes(&output_dir);

    // Local files go away only after Steam, copies, cloud upload, hooks and the size measurement are done with them.
    if !run.keep_local_files {
        artifacts.clean_local_files(run, sink);
    }

    let entry = artifacts.history_entry(run_id, run, timing, BuildStatus::Success, None);

    if run_unreal {
        let author = settings.author_display_name.clone();
        persist_post_build_versioning(data_dir, &mut run.profile, &entry, &author);
    }

    Ok(Some(entry))
}
