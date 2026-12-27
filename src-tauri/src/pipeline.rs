use crate::config_variants::{
    backup_root, find_config_variant, recover_interrupted_sessions, ConfigVariantApplier,
    ConfigVariantSession, OverlayRegistry,
};
use crate::discovery::{
    discover_unreal_engines, inspect_steam_sdk, inspect_uproject,
};
use crate::git_ops::{
    create_build_tag, inspect_git_repo, restore_after_build, run_post_sync_steps,
    sync_repository_for_build, SyncedWorkspace,
};
use crate::hooks::{HookContext, HookRunner};
use crate::notifications::{BuildNotification, BuildNotifier};
use crate::plan::PipelinePlan;
use crate::preflight::{format_blocking_errors, run_preflight, PreflightInput};
use crate::models::{
    BuildHistoryEntry, BuildProfile, BuildStatus, BuildTrigger, GlobalSettings, HookStage,
    PipelineActionMode, PipelineProgressEvent, PipelineStageCompletedEvent, PreflightStatus,
    WebhookTestResult,
};
use crate::output_mgr::{
    compress_folder_to_zip, dir_size_bytes, enforce_retention_policy_for_config,
    resolve_output_layout, resolve_zip_path_for_output, OutputRenderContext,
};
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
use crate::vault::{get_github_pat, get_profile_secrets};
use crate::versioning::{
    format_steam_description, format_version, update_default_game_ini_version, VersionParts,
};
use chrono::Utc;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Instant;
use tauri::{AppHandle, Emitter};

fn emit_progress(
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

pub fn execute_pipeline(
    app: AppHandle,
    data_dir: PathBuf,
    mut profile: BuildProfile,
    settings: GlobalSettings,
    mode: PipelineActionMode,
    existing_output_override: Option<String>,
    control: Arc<ActiveRunControl>,
    trigger: BuildTrigger,
) -> Result<Option<BuildHistoryEntry>, String> {
    let run_id = control.run_id.clone();
    let started_at = Utc::now();
    let timer = Instant::now();
    let log_file_path = get_logs_dir(&data_dir).join(format!("{run_id}.log"));
    let sink = LogSink::new(app.clone(), run_id.clone(), &log_file_path);
    let mut artifacts = RunArtifacts::default();

    let notifier = if is_build_mode(&mode) {
        BuildNotifier::for_profile(&data_dir, &profile)
    } else {
        None
    };
    if let Some(n) = &notifier {
        let started = BuildNotification::started(
            &run_id,
            &profile,
            &format_version(&profile.version_config),
            &settings.author_display_name,
            settings.language.clone(),
        )
        .with_trigger(&trigger);
        report_notifications(&sink, &n.notify_blocking(&started));
    }

    let result = execute_inner(
        &app,
        &data_dir,
        &mut profile,
        &settings,
        &mode,
        existing_output_override.as_deref(),
        &sink,
        &control,
        started_at.to_rfc3339(),
        &timer,
        &log_file_path,
        &mut artifacts,
    )
    .map(|entry| {
        entry.map(|mut e| {
            e.trigger = trigger.clone();
            e
        })
    });

    match &result {
        Ok(Some(entry)) => {
            let max_hist = settings.max_history_entries;
            let _ = append_history_entry(&data_dir, entry.clone(), max_hist);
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

            // Record failed/cancelled build history for build/pipeline runs
            if is_build_mode(&mode) {
                let project_name = Path::new(&profile.uproject_path)
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or(&profile.name)
                    .to_string();
                let fail_entry = BuildHistoryEntry {
                    id: run_id.clone(),
                    profile_id: profile.id.clone(),
                    profile_name: profile.name.clone(),
                    project_name,
                    started_at: started_at.to_rfc3339(),
                    finished_at: Utc::now().to_rfc3339(),
                    duration_secs: timer.elapsed().as_secs_f64(),
                    author: settings.author_display_name.clone(),
                    git_branch: if matches!(profile.git_config.target_mode, crate::models::GitTargetMode::DefaultBranch)
                        && (profile.git_config.target_branch.trim().is_empty()
                            || profile.git_config.target_branch.trim() == "main")
                    {
                        "default".to_string()
                    } else {
                        profile.git_config.target_branch.clone()
                    },
                    git_commit: profile.git_config.target_commit.clone().unwrap_or_default(),
                    git_commit_subject: String::new(),
                    version: format_version(&profile.version_config),
                    build_number: profile.version_config.build_number,
                    engine_version: profile.engine_id_override.clone().unwrap_or_default(),
                    platform: profile.unreal_config.platform.clone(),
                    configuration: profile.unreal_config.configuration.as_str().to_string(),
                    output_path: artifacts
                        .output_dir
                        .map(|p| p.to_string_lossy().to_string())
                        .or(existing_output_override)
                        .unwrap_or_default(),
                    zip_path: None,
                    output_size_bytes: 0,
                    steam_uploaded: false,
                    steam_app_id: None,
                    steam_build_id: None,
                    steam_branch: None,
                    steam_preview: profile.steam_config.preview_only,
                    stages_executed: vec![format!("{:?}", mode)],
                    status: if was_cancelled {
                        BuildStatus::Cancelled
                    } else {
                        BuildStatus::Failed
                    },
                    error_message: Some(err.clone()),
                    log_file_path: log_file_path.to_string_lossy().to_string(),
                    pinned: false,
                    maps_used: profile.unreal_config.selected_maps.clone(),
                    trigger: trigger.clone(),
                    config_variant: profile
                        .unreal_config
                        .selected_config_variant()
                        .map(str::to_string),
                    copies: Vec::new(),
                    cloud_uploads: Vec::new(),
                };
                if let Some(n) = &notifier {
                    let finished = BuildNotification::finished(&fail_entry, settings.language.clone());
                    report_notifications(&sink, &n.notify_blocking(&finished));
                }
                let _ = append_history_entry(&data_dir, fail_entry, settings.max_history_entries);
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

fn emit_stage_completed(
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

#[derive(Default)]
pub struct RunArtifacts {
    output_dir: Option<PathBuf>,
    hook_context: HookContext,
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
    profile: &BuildProfile,
    settings: &GlobalSettings,
    mode: &PipelineActionMode,
    existing_output_override: Option<&str>,
    sink: &LogSink,
) -> Result<(), String> {
    let secrets = get_profile_secrets(data_dir, &profile.id).unwrap_or_default();
    let report = run_preflight(&PreflightInput {
        profile,
        settings,
        mode,
        secrets: &secrets,
        existing_output_override,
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

struct WorkspaceRestorer<'a> {
    sink: &'a LogSink,
    data_dir: &'a Path,
    restore_branch_after_build: bool,
    workspace: Option<SyncedWorkspace>,
    ini_backup: Option<IniBackup>,
}

impl<'a> WorkspaceRestorer<'a> {
    fn new(sink: &'a LogSink, data_dir: &'a Path, restore_branch_after_build: bool) -> Self {
        Self {
            sink,
            data_dir,
            restore_branch_after_build,
            workspace: None,
            ini_backup: None,
        }
    }

    fn track_workspace(&mut self, workspace: SyncedWorkspace) {
        self.workspace = Some(workspace);
    }

    fn is_tracking_workspace(&self) -> bool {
        self.workspace.is_some()
    }

    fn track_ini_backup(&mut self, path: PathBuf, original: String) {
        if self.ini_backup.is_none() {
            self.ini_backup = Some(IniBackup { path, original });
        }
    }

    fn restore_now(&mut self) {
        if let Some(backup) = self.ini_backup.take() {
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
        if let Some(ws) = self.workspace.take() {
            if ws.requires_restore(self.restore_branch_after_build) {
                let pat = get_github_pat(self.data_dir).unwrap_or_default();
                let pat_opt = (!pat.trim().is_empty()).then_some(pat.as_str());
                restore_after_build(&ws, pat_opt, |l, m| self.sink.emit("git", l, m));
            }
        }
    }
}

impl Drop for WorkspaceRestorer<'_> {
    fn drop(&mut self) {
        self.restore_now();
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

#[allow(clippy::too_many_arguments)]
fn execute_inner(
    app: &AppHandle,
    data_dir: &Path,
    profile: &mut BuildProfile,
    settings: &GlobalSettings,
    mode: &PipelineActionMode,
    existing_output_override: Option<&str>,
    sink: &LogSink,
    control: &ActiveRunControl,
    started_at: String,
    timer: &Instant,
    log_file_path: &Path,
    artifacts: &mut RunArtifacts,
) -> Result<Option<BuildHistoryEntry>, String> {
    let run_id = &control.run_id;
    control.set_environment(profile.automation.enabled_environment());
    if profile.automation.run_preflight && *mode != PipelineActionMode::SteamLoginTest {
        run_blocking_preflight(data_dir, profile, settings, mode, existing_output_override, sink)?;
    }

    // Quick Steam Login Test doesn't even require uproject
    if *mode == PipelineActionMode::SteamLoginTest {
        emit_progress(app, run_id, "Steam Auth", 1, 1, 20, "Testando login no SteamCMD...", true, None);
        let sdk_path = if !profile.steam_config.steam_sdk_path_override.trim().is_empty() {
            profile.steam_config.steam_sdk_path_override.clone()
        } else {
            settings.default_steam_sdk_path.clone()
        };
        let sdk = inspect_steam_sdk(&sdk_path);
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
        sink.emit("steam", "success", "Sessão SteamCMD validada e armazenada em cache!");
        return Ok(None);
    }

    let orig_uproject = PathBuf::from(profile.uproject_path.trim());
    if profile.uproject_path.trim().is_empty() || !orig_uproject.exists() {
        return Err("Arquivo .uproject não selecionado ou não encontrado neste perfil.".to_string());
    }

    let inspection = inspect_uproject(&profile.uproject_path)?;
    let engines = discover_unreal_engines(&settings.custom_engines);

    let plan = PipelinePlan::for_mode(mode, profile);
    let (run_git, run_unreal, run_zip, run_steam) =
        (plan.run_git, plan.run_unreal, plan.run_zip, plan.run_steam);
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
    let mut stages_executed = Vec::new();

    // Active project paths (may switch to isolated git worktree!)
    let mut active_project_dir = PathBuf::from(&inspection.project_dir);
    let mut active_uproject = orig_uproject.clone();
    let mut branch_label = match profile.git_config.target_mode {
        crate::models::GitTargetMode::Branch if !profile.git_config.target_branch.trim().is_empty() => {
            profile.git_config.target_branch.clone()
        }
        _ => String::new(),
    };
    let mut commit_hash = String::new();
    let mut short_commit = String::new();
    let mut commit_subject = String::new();
    let mut restorer =
        WorkspaceRestorer::new(sink, data_dir, profile.git_config.restore_branch_after_build);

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
            &orig_uproject,
            &profile.git_config,
            &settings.default_worktree_root,
            &profile.id,
            if pat.trim().is_empty() { None } else { Some(pat.as_str()) },
            |lvl, msg| sink.emit("git", lvl, msg),
        )?;
        active_project_dir = ws.active_project_dir.clone();
        active_uproject = ws.active_uproject_path.clone();
        branch_label = ws.branch_label.clone();
        commit_hash = ws.commit_hash.clone();
        short_commit = ws.short_commit.clone();
        commit_subject = ws.commit_subject.clone();
        stages_executed.push("Git Sync".to_string());
        let post_sync = run_post_sync_steps(
            &ws.active_project_dir,
            &profile.git_config,
            if pat.trim().is_empty() { None } else { Some(pat.as_str()) },
            |lvl, msg| sink.emit("git", lvl, msg),
        );
        {
            let ctx = &mut artifacts.hook_context;
            ctx.set("PROJECT_DIR", active_project_dir.to_string_lossy().to_string());
            ctx.set("UPROJECT", active_uproject.to_string_lossy().to_string());
            ctx.set("BRANCH", branch_label.clone());
            ctx.set("COMMIT", commit_hash.clone());
            ctx.set("SHORT_COMMIT", short_commit.clone());
        }

        if *mode == PipelineActionMode::GitOnly {
            if ws.did_stash {
                sink.emit(
                    "git",
                    "warn",
                    "Suas alterações locais foram guardadas no stash 'UnrealSteamStudio-AutoStash'. Use 'git stash pop' quando quiser recuperá-las.",
                );
            }
            post_sync?;
            hooks.run(HookStage::AfterGit, &artifacts.hook_context)?;
            return Ok(None);
        }
        restorer.track_workspace(ws);
        post_sync?;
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
    if branch_label.trim().is_empty() {
        branch_label = "local".to_string();
    }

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
    let (output_dir, group_dir_opt) = match existing_output_override
        .map(str::trim)
        .filter(|ov| !ov.is_empty())
    {
        Some(ov) => {
            let custom = PathBuf::from(ov);
            let group = if custom == resolved_layout.output_dir {
                resolved_layout.group_dir.clone()
            } else {
                None
            };
            (custom, group)
        }
        None => (resolved_layout.output_dir, resolved_layout.group_dir),
    };

    let mut applied_config_variant: Option<String> = None;

    // Resolve Engine
    let mut engine_version_label = inspection.engine_association.clone();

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

        engine_version_label = engine.version.clone();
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
            if restorer.is_tracking_workspace() {
                if let Ok(original) = std::fs::read_to_string(&ini_path) {
                    restorer.track_ini_backup(ini_path, original);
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
        applied_config_variant = variant_session
            .as_ref()
            .map(|session| session.variant_name().to_string());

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

        artifacts.output_dir = Some(output_dir.clone());
        hooks.run(HookStage::AfterUnreal, &artifacts.hook_context)?;
        stages_executed.push("Unreal Build".to_string());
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
            let scope_config = profile
                .unreal_config
                .is_multi_configuration()
                .then_some(profile.unreal_config.configuration.as_str());
            enforce_retention_policy_for_config(
                &profile.output_config,
                &output_dir,
                &profile.id,
                scope_config,
                &history,
                |l, m| sink.emit("output", l, m),
            );
        }
    }

    restorer.restore_now();

    // 3. OPTIONAL ZIP COMPRESSION
    let mut zip_path_result: Option<String> = None;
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
        let zpath = resolve_zip_path_for_output(
            &profile.output_config,
            &out_ctx,
            &output_dir,
            group_dir_opt.as_deref(),
        );
        compress_folder_to_zip(&output_dir, &zpath, |l, m| sink.emit("zip", l, m))?;
        zip_path_result = Some(zpath.to_string_lossy().to_string());
        artifacts.hook_context.set("ZIP_PATH", zpath.to_string_lossy().to_string());
        stages_executed.push("ZIP".to_string());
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

    let mut copies = Vec::new();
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
        copies = storage_targets::run_copy_stage(
            data_dir,
            profile,
            settings,
            &resolved_layout.root_dir,
            &output_dir,
            zip_path_result.as_deref().map(Path::new),
            |l, m| sink.emit("copy", l, m),
        );
        stages_executed.push("Destinos".to_string());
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
    let mut cloud_uploads = Vec::new();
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
            zip_path_result.as_deref().map(Path::new),
            &resolved_layout.zip_path,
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
                cloud_uploads.push(rec);
                stages_executed.push("Google Drive".to_string());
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
    let mut steam_uploaded = false;
    let mut steam_build_id: Option<String> = None;
    if run_steam {
        hooks.run(HookStage::BeforeSteam, &artifacts.hook_context)?;
        stage_idx += 1;
        emit_progress(
            app,
            run_id,
            "Steam Upload",
            stage_idx,
            total_stages,
            85,
            "Enviando depots para Steamworks (SteamPipe)...",
            true,
            None,
        );
        let sdk_path = if !profile.steam_config.steam_sdk_path_override.trim().is_empty() {
            profile.steam_config.steam_sdk_path_override.clone()
        } else {
            settings.default_steam_sdk_path.clone()
        };
        let sdk = inspect_steam_sdk(&sdk_path);
        let secrets = get_profile_secrets(data_dir, &profile.id)?;
        let archive_opt = if output_dir.exists() {
            Some(output_dir.as_path())
        } else {
            None
        };
        steam_build_id = run_steampipe_upload(
            app,
            &sdk,
            &profile.steam_config,
            &secrets,
            &profile.id,
            &steam_desc,
            archive_opt,
            &profile.unreal_config.platform,
            &profile.unreal_config.server_platform,
            false,
            sink,
            control,
        )?;
        steam_uploaded = true;
        stages_executed.push("Steam Upload".to_string());
        sink.emit("steam", "success", "Pipeline SteamPipe finalizada com sucesso!");
        if !profile.steam_config.preview_only && profile.steam_config.auto_live_branch().is_none() {
            sink.emit(
                "steam",
                "info",
                &format!(
                    "A build {} foi enviada sem ativar nenhuma branch. Para colocá-la na default ou em outra branch, abra {}",
                    steam_build_id.as_deref().unwrap_or("nova"),
                    profile.steam_config.builds_page_url()
                ),
            );
        }
        artifacts
            .hook_context
            .set("STEAM_BUILD_ID", steam_build_id.clone().unwrap_or_default());
        hooks.run(HookStage::AfterSteam, &artifacts.hook_context)?;
    }

    let used_build_number = profile.version_config.build_number;

    if run_git && profile.git_config.tag_on_success && !commit_hash.is_empty() {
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

    let zip_path_opt = zip_path_result.as_deref().map(Path::new);
    let uncompressed_size = if output_dir.exists() {
        dir_size_bytes(&output_dir)
    } else {
        0
    };
    let zip_size = zip_path_opt
        .and_then(|zp| std::fs::metadata(zp).ok())
        .map(|m| m.len())
        .unwrap_or(0);

    // Defer local cleanups until Steam upload, copies, cloud upload, hooks and size measurement are done.
    let mut removed_uncompressed_after_zip = false;
    if !cloud_uploads.is_empty() && profile.output_config.cloud_target.delete_local_after_upload {
        crate::cloud_storage::cleanup_local_artifacts_after_cloud_upload(
            &profile.output_config,
            &output_dir,
            zip_path_opt,
            |l, m| sink.emit("cloud", l, m),
        );
    } else if run_zip {
        removed_uncompressed_after_zip = crate::output_mgr::cleanup_folder_after_zip(
            &profile.output_config,
            &output_dir,
            zip_path_opt,
            |l, m| sink.emit("zip", l, m),
        );
    }

    let size_bytes = if removed_uncompressed_after_zip && zip_size > 0 {
        zip_size
    } else {
        uncompressed_size
    };

    let entry = BuildHistoryEntry {
        id: run_id.clone(),
        profile_id: profile.id.clone(),
        profile_name: profile.name.clone(),
        project_name: inspection.project_name,
        started_at,
        finished_at: Utc::now().to_rfc3339(),
        duration_secs: timer.elapsed().as_secs_f64(),
        author: settings.author_display_name.clone(),
        git_branch: branch_label,
        git_commit: commit_hash,
        git_commit_subject: commit_subject,
        version: version_str,
        build_number: used_build_number,
        engine_version: engine_version_label,
        platform: profile.unreal_config.platform.clone(),
        configuration: profile.unreal_config.configuration.as_str().to_string(),
        output_path: output_dir.to_string_lossy().to_string(),
        zip_path: zip_path_result,
        output_size_bytes: size_bytes,
        steam_uploaded,
        steam_app_id: if steam_uploaded {
            Some(profile.steam_config.app_id.clone())
        } else {
            None
        },
        steam_build_id,
        steam_branch: if steam_uploaded {
            profile.steam_config.auto_live_branch().map(str::to_string)
        } else {
            None
        },
        steam_preview: profile.steam_config.preview_only,
        stages_executed,
        status: BuildStatus::Success,
        error_message: None,
        log_file_path: log_file_path.to_string_lossy().to_string(),
        pinned: false,
        maps_used: profile.unreal_config.selected_maps.clone(),
        trigger: BuildTrigger::default(),
        config_variant: applied_config_variant,
        copies,
        cloud_uploads,
    };

    if run_unreal {
        persist_post_build_versioning(data_dir, profile, &entry, &settings.author_display_name);
    }

    Ok(Some(entry))
}
