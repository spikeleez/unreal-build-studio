mod app_updater;
mod build_queue;
mod build_scheduler;
mod changelog;
mod config_variants;
mod discovery;
mod git_ops;
mod hooks;
mod http_client;
mod log_summary;
mod models;
mod notifications;
mod output_mgr;
mod pipeline;
mod plan;
mod preflight;
mod queue_dispatcher;
mod repo_config;
mod run_launcher;
mod schedule_triggers;
mod runner;
mod single_instance;
mod steam;
mod storage;
mod tray_manager;
mod unreal;
mod vault;
mod versioning;
mod window_state;

use models::{
    ArtifactCleanupResult, BuildHistoryEntry, BuildLogSummary, BuildProfile, DiskVolumeInfo,
    EngineInstallation, GitBranchesSnapshot, GitCommitInfo, GitHubRepoSummary, GitRepoStatus, GlobalSecretsStatus,
    GlobalSettings, HubProjectQuickInfo, IdeInstallation, OutputLayoutPreview,
    PipelineActionMode, PreflightReport, ProjectRepoConfigStatus,
    ProfileSecretsInput, ProfileSecretsStatus, ProjectInspection, SteamSdkInfo, VdfPreview,
    WebhookSecretStatus, WebhookTestResult,
};
use runner::ActiveRunControl;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, State};
use uuid::Uuid;

pub(crate) struct AppState {
    pub(crate) data_dir: PathBuf,
    pub(crate) active_run: Mutex<Option<Arc<ActiveRunControl>>>,
    cached_engines: tokio::sync::Mutex<Option<Vec<EngineInstallation>>>,
    cached_ides: tokio::sync::Mutex<Option<Vec<IdeInstallation>>>,
    pub(crate) allow_exit: std::sync::atomic::AtomicBool,
    pub(crate) tray_snapshot: Mutex<Option<serde_json::Value>>,
    pub(crate) active_prompt: Mutex<Option<tray_manager::TrayPromptPayload>>,
    pub(crate) active_notification: Mutex<Option<serde_json::Value>>,
    pub(crate) instance_guard: Mutex<Option<single_instance::SingleInstanceGuard>>,
}

impl AppState {
    pub(crate) fn start_single_instance_ipc(&self, app: &AppHandle) {
        if let Ok(mut guard) = self.instance_guard.lock() {
            if let Some(ref mut lock_guard) = *guard {
                let app_handle = app.clone();
                single_instance::start_ipc_server(lock_guard, move |show_main| {
                    if show_main {
                        let app_main = app_handle.clone();
                        let _ = app_handle.run_on_main_thread(move || {
                            tray_manager::show_main_window_inner(&app_main);
                        });
                    }
                });
            }
        }
    }

    pub(crate) fn release_single_instance(&self) {
        if let Ok(mut guard) = self.instance_guard.lock() {
            if let Some(mut lock_guard) = guard.take() {
                lock_guard.release();
            }
        }
    }

    pub(crate) fn reacquire_single_instance(&self, app: &AppHandle) {
        let should_acquire = self
            .instance_guard
            .lock()
            .map(|g| g.is_none())
            .unwrap_or(false);
        if !should_acquire {
            return;
        }
        if let single_instance::InstanceAcquisition::Primary(new_guard) =
            single_instance::acquire_or_notify(true)
        {
            if let Ok(mut guard) = self.instance_guard.lock() {
                *guard = Some(new_guard);
            }
            self.start_single_instance_ipc(app);
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppUpdateStatus {
    current_version: String,
    updater_configured: bool,
    repo_url: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RescanResult {
    engines: Vec<EngineInstallation>,
    ides: Vec<IdeInstallation>,
}

async fn get_engines_cached(state: &AppState) -> Result<Vec<EngineInstallation>, String> {
    {
        let guard = state.cached_engines.lock().await;
        if let Some(ref list) = *guard {
            return Ok(list.clone());
        }
    }
    let data_dir = state.data_dir.clone();
    let discovered = tauri::async_runtime::spawn_blocking(move || {
        let settings = storage::load_settings(&data_dir)?;
        Ok::<Vec<EngineInstallation>, String>(discovery::discover_unreal_engines(
            &settings.custom_engines,
        ))
    })
    .await
    .map_err(|e| format!("Falha interna buscando engines: {e}"))??;

    let mut guard = state.cached_engines.lock().await;
    *guard = Some(discovered.clone());
    Ok(discovered)
}

async fn get_ides_cached(state: &AppState) -> Result<Vec<IdeInstallation>, String> {
    {
        let guard = state.cached_ides.lock().await;
        if let Some(ref list) = *guard {
            return Ok(list.clone());
        }
    }
    let data_dir = state.data_dir.clone();
    let discovered = tauri::async_runtime::spawn_blocking(move || {
        let settings = storage::load_settings(&data_dir)?;
        Ok::<Vec<IdeInstallation>, String>(discovery::discover_ides(&settings.custom_ides))
    })
    .await
    .map_err(|e| format!("Falha interna buscando IDEs: {e}"))??;

    let mut guard = state.cached_ides.lock().await;
    *guard = Some(discovered.clone());
    Ok(discovered)
}

#[tauri::command]
async fn get_global_settings(state: State<'_, AppState>) -> Result<GlobalSettings, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || storage::load_settings(&data_dir))
        .await
        .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn save_global_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: GlobalSettings,
) -> Result<GlobalSettings, String> {
    let data_dir = state.data_dir.clone();
    let launch_on_startup = settings.launch_on_startup;
    let saved = tauri::async_runtime::spawn_blocking(move || {
        storage::save_settings(&data_dir, &settings)?;
        tray_manager::apply_windows_autostart(launch_on_startup)?;
        Ok::<GlobalSettings, String>(settings)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))??;

    *state.cached_engines.lock().await = None;
    *state.cached_ides.lock().await = None;
    app_updater::on_settings_saved(&app, &saved);
    Ok(saved)
}

#[tauri::command]
async fn get_global_secrets_status(
    state: State<'_, AppState>,
) -> Result<GlobalSecretsStatus, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || vault::get_global_secrets_status(&data_dir))
        .await
        .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn set_github_pat(
    state: State<'_, AppState>,
    pat: String,
) -> Result<GlobalSecretsStatus, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || vault::set_github_pat(&data_dir, pat))
        .await
        .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn get_profile_secrets_status(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<ProfileSecretsStatus, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        vault::get_profile_secrets_status(&data_dir, &profile_id)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn update_profile_secrets(
    state: State<'_, AppState>,
    profile_id: String,
    input: ProfileSecretsInput,
) -> Result<ProfileSecretsStatus, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        vault::update_profile_secrets(&data_dir, &profile_id, input)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn get_webhook_secrets_status(
    state: State<'_, AppState>,
    profile_id: String,
    target_ids: Vec<String>,
) -> Result<Vec<WebhookSecretStatus>, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        vault::get_webhook_secrets_status(&data_dir, &profile_id, &target_ids)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn set_webhook_url(
    state: State<'_, AppState>,
    profile_id: String,
    target_id: String,
    url: String,
) -> Result<WebhookSecretStatus, String> {
    if !url.trim().is_empty() {
        notifications::validate_webhook_url(&url)?;
    }
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        vault::set_webhook_url(&data_dir, &profile_id, &target_id, &url)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn test_webhook(
    state: State<'_, AppState>,
    profile: BuildProfile,
    target_id: String,
) -> Result<WebhookTestResult, String> {
    let data_dir = state.data_dir.clone();
    let settings = {
        let dir = data_dir.clone();
        tauri::async_runtime::spawn_blocking(move || storage::load_settings(&dir))
            .await
            .map_err(|e| format!("Erro interno: {e}"))??
    };
    let notification = notifications::BuildNotification::test(
        &profile,
        &settings.author_display_name,
        settings.language.clone(),
    );
    Ok(notifications::send_test_notification(&data_dir, &profile, &target_id, &notification).await)
}

#[tauri::command]
async fn discover_engines(state: State<'_, AppState>) -> Result<Vec<EngineInstallation>, String> {
    get_engines_cached(&state).await
}

#[tauri::command]
async fn discover_ides(state: State<'_, AppState>) -> Result<Vec<IdeInstallation>, String> {
    get_ides_cached(&state).await
}

#[tauri::command]
async fn rescan_environment(state: State<'_, AppState>) -> Result<RescanResult, String> {
    *state.cached_engines.lock().await = None;
    *state.cached_ides.lock().await = None;
    let engines = get_engines_cached(&state).await?;
    let ides = get_ides_cached(&state).await?;
    Ok(RescanResult { engines, ides })
}

#[tauri::command]
async fn inspect_project(uproject_path: String) -> Result<ProjectInspection, String> {
    tauri::async_runtime::spawn_blocking(move || discovery::inspect_uproject(&uproject_path))
        .await
        .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn inspect_hub_project_quick(uproject_path: String) -> Result<HubProjectQuickInfo, String> {
    tauri::async_runtime::spawn_blocking(move || discovery::inspect_hub_project_quick(&uproject_path))
        .await
        .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn inspect_project_repo_config(
    profile: BuildProfile,
) -> Result<ProjectRepoConfigStatus, String> {
    tauri::async_runtime::spawn_blocking(move || Ok(repo_config::inspect_repo_config_status(&profile)))
        .await
        .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn save_project_repo_config(
    profile: BuildProfile,
    save_preset_for_config: bool,
) -> Result<ProjectRepoConfigStatus, String> {
    tauri::async_runtime::spawn_blocking(move || {
        repo_config::save_profile_to_repo_config(&profile, save_preset_for_config)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn reset_project_to_repo_config(
    state: State<'_, AppState>,
    profile: BuildProfile,
    preset_name: Option<String>,
) -> Result<BuildProfile, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        repo_config::reset_profile_to_repo(&data_dir, profile, preset_name)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn inspect_steam_sdk(sdk_path: String) -> Result<SteamSdkInfo, String> {
    tauri::async_runtime::spawn_blocking(move || discovery::inspect_steam_sdk(&sdk_path))
        .await
        .map_err(|e| format!("Erro interno: {e}"))
}

#[tauri::command]
async fn list_profiles(state: State<'_, AppState>) -> Result<Vec<BuildProfile>, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut profiles = storage::list_profiles(&data_dir)?;
        if profiles.is_empty() {
            let settings = storage::load_settings(&data_dir)?;
            let default_profile =
                storage::create_blank_profile("Perfil Padrão", &settings.default_builds_root);
            let saved = storage::save_profile(&data_dir, default_profile)?;
            profiles.push(saved);
        }
        Ok(profiles)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn create_profile(
    state: State<'_, AppState>,
    name: String,
) -> Result<BuildProfile, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let settings = storage::load_settings(&data_dir)?;
        let profile = storage::create_blank_profile(&name, &settings.default_builds_root);
        storage::save_profile(&data_dir, profile)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn save_profile(
    state: State<'_, AppState>,
    profile: BuildProfile,
) -> Result<BuildProfile, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let saved = storage::save_profile(&data_dir, profile)?;
        let target_ids: Vec<String> = saved
            .notification_config
            .targets
            .iter()
            .map(|t| t.id.clone())
            .collect();
        let _ = vault::prune_webhook_urls(&data_dir, &saved.id, &target_ids);
        Ok(saved)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn duplicate_profile(
    state: State<'_, AppState>,
    profile_id: String,
    new_name: String,
) -> Result<BuildProfile, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut original = storage::get_profile(&data_dir, &profile_id)?;
        original.id = Uuid::new_v4().to_string();
        original.name = new_name;
        original.created_at = chrono::Utc::now().to_rfc3339();
        original.updated_at = original.created_at.clone();
        storage::save_profile(&data_dir, original)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn delete_profile(state: State<'_, AppState>, profile_id: String) -> Result<(), String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        storage::delete_profile(&data_dir, &profile_id)?;
        let _ = vault::delete_profile_secrets(&data_dir, &profile_id);
        Ok(())
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn export_profile_json(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<String, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let profile = storage::get_profile(&data_dir, &profile_id)?;
        let settings = storage::load_settings(&data_dir).ok();
        let env = storage::build_export_envelope_signed(&profile, settings.as_ref());
        serde_json::to_string_pretty(&env).map_err(|e| format!("Erro exportando JSON: {e}"))
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn import_profile_json(
    state: State<'_, AppState>,
    raw_json: String,
) -> Result<BuildProfile, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let imported = storage::parse_imported_profile(&raw_json)?;
        storage::save_profile(&data_dir, imported)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn write_text_file(path: String, content: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        fs::write(&path, content).map_err(|e| format!("Erro gravando arquivo {path}: {e}"))
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn read_text_file(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        fs::read_to_string(&path).map_err(|e| format!("Erro lendo arquivo {path}: {e}"))
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn git_inspect_repo(project_dir: String) -> Result<GitRepoStatus, String> {
    tauri::async_runtime::spawn_blocking(move || git_ops::inspect_git_repo(Path::new(&project_dir)))
        .await
        .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn git_list_branches_fast(project_dir: String) -> Result<GitBranchesSnapshot, String> {
    tauri::async_runtime::spawn_blocking(move || {
        git_ops::inspect_git_branches_fast(Path::new(&project_dir))
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn git_sync_remote_head(
    state: State<'_, AppState>,
    repo_dir: String,
) -> Result<GitRepoStatus, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let pat = vault::get_github_pat(&data_dir).unwrap_or_default();
        let pat_opt = if pat.trim().is_empty() {
            None
        } else {
            Some(pat.as_str())
        };
        let (_, status) = git_ops::sync_remote_head_and_inspect(Path::new(&repo_dir), pat_opt)?;
        Ok(status)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn git_fetch(state: State<'_, AppState>, repo_dir: String) -> Result<String, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let pat = vault::get_github_pat(&data_dir).unwrap_or_default();
        let pat_opt = if pat.trim().is_empty() {
            None
        } else {
            Some(pat.as_str())
        };
        git_ops::fetch_remote(Path::new(&repo_dir), pat_opt)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn git_checkout_branch(repo_dir: String, branch: String) -> Result<GitRepoStatus, String> {
    tauri::async_runtime::spawn_blocking(move || {
        git_ops::checkout_branch(Path::new(&repo_dir), &branch)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn git_list_commits(
    repo_dir: String,
    branch_or_ref: String,
    limit: usize,
) -> Result<Vec<GitCommitInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        git_ops::list_commits(Path::new(&repo_dir), &branch_or_ref, limit)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn github_fetch_summary(
    state: State<'_, AppState>,
    owner_repo: String,
) -> Result<GitHubRepoSummary, String> {
    let data_dir = state.data_dir.clone();
    let pat = tauri::async_runtime::spawn_blocking(move || {
        vault::get_github_pat(&data_dir).unwrap_or_default()
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?;
    let pat_opt = if pat.trim().is_empty() {
        None
    } else {
        Some(pat.as_str())
    };
    git_ops::fetch_github_summary(&owner_repo, pat_opt).await
}

fn build_output_layout(
    profile: &BuildProfile,
    project_name: &str,
    branch: &str,
    short_commit: &str,
) -> output_mgr::ResolvedOutputLayout {
    let version = versioning::format_version(&profile.version_config);
    let ctx = output_mgr::OutputRenderContext {
        project_name,
        config_name: profile.unreal_config.configuration.as_str(),
        platform: &profile.unreal_config.platform,
        version: &version,
        build_number: profile.version_config.build_number,
        branch,
        short_commit,
        config_variant: profile.unreal_config.selected_config_variant(),
    };
    output_mgr::resolve_output_layout(&profile.output_config, &ctx)
}

#[tauri::command]
async fn preview_output_paths(
    profile: BuildProfile,
    project_name: String,
    branch: String,
    short_commit: String,
) -> Result<(String, String), String> {
    let layout = build_output_layout(&profile, &project_name, &branch, &short_commit);
    Ok((
        layout.output_dir.to_string_lossy().to_string(),
        layout.zip_path.to_string_lossy().to_string(),
    ))
}

#[tauri::command]
async fn preview_output_layout(
    profile: BuildProfile,
    project_name: String,
    branch: String,
    short_commit: String,
) -> Result<OutputLayoutPreview, String> {
    let layout = build_output_layout(&profile, &project_name, &branch, &short_commit);
    Ok(OutputLayoutPreview {
        root_dir: layout.root_dir.to_string_lossy().to_string(),
        group_dir: layout
            .group_dir
            .map(|p| p.to_string_lossy().to_string()),
        output_dir: layout.output_dir.to_string_lossy().to_string(),
        zip_path: layout.zip_path.to_string_lossy().to_string(),
    })
}

#[tauri::command]
async fn preview_unreal_command(
    state: State<'_, AppState>,
    profile: BuildProfile,
    project_association: String,
    project_name: String,
    branch: String,
    short_commit: String,
) -> Result<String, String> {
    let engines = get_engines_cached(&state).await?;
    let engine = unreal::resolve_engine_for_project(
        &engines,
        profile.engine_id_override.as_deref(),
        &project_association,
    )
    .ok_or_else(|| "Nenhuma Unreal Engine instalada encontrada.".to_string())?;
    let layout = build_output_layout(&profile, &project_name, &branch, &short_commit);
    let out_dir = layout.output_dir;
    let client_cmd = unreal::build_uat_command_string(
        Path::new(&engine.install_dir),
        Path::new(&profile.uproject_path),
        &profile.unreal_config,
        &out_dir,
        false,
    );
    if profile.unreal_config.build_server_also {
        let server_cmd = unreal::build_uat_command_string(
            Path::new(&engine.install_dir),
            Path::new(&profile.uproject_path),
            &profile.unreal_config,
            &out_dir,
            true,
        );
        Ok(format!(
            "// Client/Game:\n{client_cmd}\n\n// Dedicated Server:\n{server_cmd}"
        ))
    } else {
        Ok(client_cmd)
    }
}

#[tauri::command]
async fn preview_steam_vdf(
    state: State<'_, AppState>,
    profile: BuildProfile,
    project_name: String,
    branch: String,
    short_commit: String,
) -> Result<VdfPreview, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let settings = storage::load_settings(&data_dir)?;
        let sdk_path = if !profile.steam_config.steam_sdk_path_override.trim().is_empty() {
            &profile.steam_config.steam_sdk_path_override
        } else {
            &settings.default_steam_sdk_path
        };
        let sdk = discovery::inspect_steam_sdk(sdk_path);
        let out_dir = build_output_layout(&profile, &project_name, &branch, &short_commit).output_dir;
        let desc = versioning::format_steam_description(
            &profile.version_config,
            &project_name,
            &branch,
            &short_commit,
            profile.unreal_config.configuration.as_str(),
        );
        Ok(steam::generate_vdf_preview(
            &profile.steam_config,
            if sdk.valid { Some(&sdk) } else { None },
            &profile.id,
            &desc,
            Some(&out_dir),
            &profile.unreal_config.platform,
            &profile.unreal_config.server_platform,
        ))
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn open_in_unreal_editor(
    state: State<'_, AppState>,
    uproject_path: String,
    engine_id_override: Option<String>,
) -> Result<(), String> {
    let engines = get_engines_cached(&state).await?;
    tauri::async_runtime::spawn_blocking(move || {
        let inspection = discovery::inspect_uproject(&uproject_path)?;
        let engine = unreal::resolve_engine_for_project(
            &engines,
            engine_id_override.as_deref(),
            &inspection.engine_association,
        )
        .ok_or_else(|| "Nenhuma instalação da Unreal Engine encontrada.".to_string())?;
        unreal::launch_unreal_editor(Path::new(&engine.install_dir), Path::new(&uproject_path))
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn open_in_ide(
    state: State<'_, AppState>,
    uproject_path: String,
    ide_id: String,
) -> Result<(), String> {
    let ides = get_ides_cached(&state).await?;
    tauri::async_runtime::spawn_blocking(move || {
        let ide = ides
            .iter()
            .find(|i| i.id == ide_id)
            .ok_or_else(|| "IDE selecionada não encontrada.".to_string())?;
        let inspection = discovery::inspect_uproject(&uproject_path)?;
        unreal::launch_ide_for_project(ide, &inspection)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn open_folder_in_explorer(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = Path::new(&path);
        if !p.exists() {
            return Err(format!("Caminho não existe: {path}"));
        }
        std::process::Command::new("explorer.exe")
            .arg(p)
            .spawn()
            .map_err(|e| format!("Falha abrindo Explorer: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn open_git_bash(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || git_ops::launch_git_bash(Path::new(&path)))
        .await
        .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn sync_version_ini_now(
    uproject_path: String,
    version_str: String,
) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let project_dir = Path::new(&uproject_path)
            .parent()
            .ok_or_else(|| "Caminho de projeto inválido".to_string())?;
        versioning::update_default_game_ini_version(project_dir, &version_str)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn start_pipeline(
    app: AppHandle,
    profile: BuildProfile,
    mode: PipelineActionMode,
    existing_output_override: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        run_launcher::launch_pipeline(
            &app,
            run_launcher::PipelineLaunchRequest {
                profile,
                mode,
                existing_output_override,
                trigger: models::BuildTrigger::manual(),
                persist_profile: true,
                run_id: None,
            },
        )
        .map_err(run_launcher::LaunchError::into_message)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
fn cancel_pipeline(state: State<AppState>) -> Result<(), String> {
    let guard = state
        .active_run
        .lock()
        .map_err(|_| "Erro de sincronização".to_string())?;
    if let Some(ctrl) = guard.as_ref() {
        ctrl.cancel();
        Ok(())
    } else {
        Err("Nenhuma pipeline rodando no momento.".to_string())
    }
}

#[tauri::command]
fn send_steam_guard_input(state: State<AppState>, code: String) -> Result<(), String> {
    let guard = state
        .active_run
        .lock()
        .map_err(|_| "Erro de sincronização".to_string())?;
    if let Some(ctrl) = guard.as_ref() {
        ctrl.send_pty_input(&code)
    } else {
        Err("Nenhum processo SteamCMD ativo.".to_string())
    }
}

#[tauri::command]
fn is_pipeline_running(state: State<AppState>) -> bool {
    state
        .active_run
        .lock()
        .map(|g| g.is_some())
        .unwrap_or(false)
}

#[tauri::command]
async fn list_build_history(state: State<'_, AppState>) -> Result<Vec<BuildHistoryEntry>, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || storage::load_history(&data_dir))
        .await
        .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn delete_history_entry(
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<BuildHistoryEntry>, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || storage::delete_history_entry(&data_dir, &id))
        .await
        .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn clear_build_history(state: State<'_, AppState>) -> Result<(), String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || storage::clear_history(&data_dir))
        .await
        .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn toggle_pin_history_entry(
    state: State<'_, AppState>,
    id: String,
    pinned: bool,
) -> Result<Vec<BuildHistoryEntry>, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        storage::toggle_pin_history_entry(&data_dir, &id, pinned)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn get_disk_volume_info(
    state: State<'_, AppState>,
    root_path: String,
) -> Result<DiskVolumeInfo, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let history = storage::load_history(&data_dir).unwrap_or_default();
        Ok(output_mgr::collect_disk_volume_info(&root_path, &history))
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn delete_build_artifacts(
    state: State<'_, AppState>,
    ids: Vec<String>,
) -> Result<ArtifactCleanupResult, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut stop_roots: Vec<PathBuf> = storage::list_profiles(&data_dir)
            .unwrap_or_default()
            .into_iter()
            .map(|p| output_mgr::resolve_root_dir(&p.output_config.output_root_dir))
            .collect();
        if let Ok(settings) = storage::load_settings(&data_dir) {
            stop_roots.push(output_mgr::resolve_root_dir(&settings.default_builds_root));
        }
        storage::modify_history(&data_dir, |history| {
            output_mgr::delete_artifacts_for_entries(history, &ids, &stop_roots)
        })
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn read_build_log_file(log_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        fs::read_to_string(&log_path).map_err(|e| format!("Não foi possível abrir log: {e}"))
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn run_preflight_check(
    state: State<'_, AppState>,
    profile: BuildProfile,
    mode: PipelineActionMode,
    existing_output_override: Option<String>,
) -> Result<PreflightReport, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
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
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
async fn summarize_build_log(log_path: String) -> Result<BuildLogSummary, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let content = fs::read_to_string(&log_path)
            .map_err(|e| format!("Não foi possível abrir log: {e}"))?;
        Ok(log_summary::summarize_log(&content))
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
fn get_app_update_status(app: AppHandle) -> AppUpdateStatus {
    AppUpdateStatus {
        current_version: app.package_info().version.to_string(),
        updater_configured: app_updater::is_pubkey_configured(&app),
        repo_url: app_updater::REPO_URL.to_string(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let launch_in_tray = std::env::args().any(|a| a == "--tray");
    let instance_guard = match single_instance::acquire_or_notify(launch_in_tray) {
        single_instance::InstanceAcquisition::Primary(g) => g,
        single_instance::InstanceAcquisition::Delegated => return,
    };

    let data_dir = storage::get_data_dir();
    let state = AppState {
        data_dir,
        active_run: Mutex::new(None),
        cached_engines: tokio::sync::Mutex::new(None),
        cached_ides: tokio::sync::Mutex::new(None),
        allow_exit: std::sync::atomic::AtomicBool::new(false),
        tray_snapshot: Mutex::new(None),
        active_prompt: Mutex::new(None),
        active_notification: Mutex::new(None),
        instance_guard: Mutex::new(Some(instance_guard)),
    };

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            app.manage(app_updater::AppUpdaterState::new(app.handle()));
            let data_dir = app.state::<AppState>().data_dir.clone();
            config_variants::recover_interrupted_sessions(
                &config_variants::backup_root(&data_dir),
                &|_, _| {},
            );
            app.manage(queue_dispatcher::BuildQueueState::load(data_dir.clone()));
            app.manage(build_scheduler::BuildSchedulerState::load(data_dir.clone()));
            app.manage(window_state::WindowStateStore::load(data_dir));
            build_scheduler::start_scheduler(app.handle().clone());
            tray_manager::setup_tray_and_windows(app)?;
            app.state::<AppState>().start_single_instance_ipc(app.handle());
            app_updater::schedule_startup_and_periodic_checks(app.handle().clone());
            Ok(())
        })
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            get_global_settings,
            save_global_settings,
            get_global_secrets_status,
            set_github_pat,
            get_profile_secrets_status,
            update_profile_secrets,
            get_webhook_secrets_status,
            set_webhook_url,
            test_webhook,
            discover_engines,
            discover_ides,
            rescan_environment,
            inspect_project,
            inspect_hub_project_quick,
            inspect_project_repo_config,
            save_project_repo_config,
            reset_project_to_repo_config,
            inspect_steam_sdk,
            list_profiles,
            create_profile,
            save_profile,
            duplicate_profile,
            delete_profile,
            export_profile_json,
            import_profile_json,
            write_text_file,
            read_text_file,
            git_inspect_repo,
            git_list_branches_fast,
            git_sync_remote_head,
            git_fetch,
            git_checkout_branch,
            git_list_commits,
            github_fetch_summary,
            preview_output_paths,
            preview_output_layout,
            preview_unreal_command,
            preview_steam_vdf,
            open_in_unreal_editor,
            open_in_ide,
            open_folder_in_explorer,
            open_git_bash,
            sync_version_ini_now,
            start_pipeline,
            cancel_pipeline,
            send_steam_guard_input,
            is_pipeline_running,
            list_build_history,
            delete_history_entry,
            clear_build_history,
            toggle_pin_history_entry,
            get_disk_volume_info,
            delete_build_artifacts,
            read_build_log_file,
            run_preflight_check,
            summarize_build_log,
            config_variants::commands::list_config_variants,
            config_variants::commands::preview_config_variant,
            get_app_update_status,
            queue_dispatcher::get_build_queue,
            queue_dispatcher::enqueue_profile_builds,
            queue_dispatcher::remove_queued_build,
            queue_dispatcher::move_queued_build,
            queue_dispatcher::clear_build_queue,
            queue_dispatcher::set_build_queue_paused,
            queue_dispatcher::set_build_queue_stop_on_failure,
            build_scheduler::list_build_schedules,
            build_scheduler::save_build_schedule,
            build_scheduler::delete_build_schedule,
            build_scheduler::set_build_schedule_enabled,
            build_scheduler::run_build_schedule_now,
            build_scheduler::inspect_schedule_branches,
            app_updater::get_app_updater_snapshot,
            app_updater::check_app_updates,
            app_updater::download_app_update,
            app_updater::install_pending_update,
            app_updater::get_release_patch_notes,
            app_updater::list_hotfix_patch_notes,
            tray_manager::sync_tray_snapshot,
            tray_manager::get_tray_snapshot,
            tray_manager::show_main_window,
            tray_manager::hide_main_to_tray,
            tray_manager::hide_tray_popup,
            tray_manager::resize_tray_popup,
            tray_manager::set_tray_pinned,
            tray_manager::trigger_tray_command,
            tray_manager::open_prompt_window,
            tray_manager::get_active_prompt,
            tray_manager::resize_prompt_window,
            tray_manager::hide_prompt_window,
            tray_manager::show_tray_notification,
            tray_manager::get_tray_notification,
            tray_manager::resize_notify_window,
            tray_manager::hide_tray_notification,
            tray_manager::is_main_window_active,
            tray_manager::exit_application
        ])
        .build(tauri::generate_context!())
        .expect("Erro compilando Unreal Build Studio");

    app.run(|app_handle, event| match event {
        tauri::RunEvent::ExitRequested { api, .. } => {
            let state = app_handle.state::<AppState>();
            if !state.allow_exit.load(std::sync::atomic::Ordering::SeqCst) {
                api.prevent_exit();
            }
        }
        tauri::RunEvent::Exit => {
            let _ = app_handle.remove_tray_by_id(tray_manager::MAIN_TRAY_ID);
            let state = app_handle.state::<AppState>();
            state.release_single_instance();
        }
        _ => {}
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{MapSelectionMode, ProfileSecretsInput};
    use std::path::PathBuf;

    fn temp_dir(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("unrealsteam_test_{}_{}", name, Uuid::new_v4()));
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn dpapi_vault_and_safe_profile_export() {
        let dir = temp_dir("vault");
        let profile = storage::create_blank_profile("TestGame", "E:\\Builds");
        let saved = storage::save_profile(&dir, profile).unwrap();

        let status = vault::update_profile_secrets(
            &dir,
            &saved.id,
            ProfileSecretsInput {
                steam_username: Some("my_publisher".to_string()),
                steam_password: Some("SuperSecretPass123!".to_string()),
                pak_sign_password: Some("PakSecret".to_string()),
            },
        )
        .unwrap();
        assert!(status.has_steam_username);
        assert!(status.has_steam_password);

        let loaded = vault::get_profile_secrets(&dir, &saved.id).unwrap();
        assert_eq!(loaded.steam_username, "my_publisher");
        assert_eq!(loaded.steam_password, "SuperSecretPass123!");

        let env = storage::build_export_envelope(&saved);
        let exported_json = serde_json::to_string_pretty(&env).unwrap();
        assert!(!exported_json.contains("my_publisher"));
        assert!(!exported_json.contains("SuperSecretPass123!"));
        assert!(!exported_json.contains("PakSecret"));

        let imported = storage::parse_imported_profile(&exported_json).unwrap();
        assert_ne!(imported.id, saved.id);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn unreal_cmd_and_steam_vdf_and_zip() {
        let mut profile = storage::create_blank_profile("MyGame", "C:\\Builds");
        profile.unreal_config.map_selection_mode = MapSelectionMode::Selected;
        profile.unreal_config.selected_maps = vec![
            "/Game/Maps/Title".to_string(),
            "/Game/Maps/Arena".to_string(),
        ];
        profile.steam_config.app_id = "480000".to_string();
        profile.steam_config.set_live_branch = "development".to_string();
        profile.steam_config.depots[0].depot_id = "480001".to_string();

        let cmd = unreal::build_uat_command_string(
            Path::new("C:\\UE_5.8"),
            Path::new("C:\\Projects\\MyGame\\MyGame.uproject"),
            &profile.unreal_config,
            Path::new("C:\\Builds\\MyGame_v0.1.0"),
            false,
        );
        assert!(cmd.contains("BuildCookRun"));
        assert!(cmd.contains("-MapsToCook=\"/Game/Maps/Title+/Game/Maps/Arena\""));
        assert!(cmd.contains("-pak"));
        assert!(cmd.contains("-iostore"));
        assert!(cmd.contains("-compressed"));
        assert!(cmd.contains("-prereqs"));
        assert!(!cmd.contains("-SkipCookingEditorContent"));
        assert!(!cmd.contains("-makebinaryconfig"));

        // Verify legacy v0 profile JSON (without profileRevision) migrates safely once
        let legacy_dir = temp_dir("legacy_mig");
        let mut legacy = storage::create_blank_profile("Legacy", "C:\\Builds");
        legacy.profile_revision = 0;
        legacy.unreal_config.skip_cooking_editor_content = true;
        legacy.unreal_config.make_binary_config = true;
        legacy.git_config.target_mode = crate::models::GitTargetMode::DefaultBranch;
        legacy.git_config.target_branch = "main".to_string();
        let prof_dir = legacy_dir.join("profiles");
        fs::create_dir_all(&prof_dir).unwrap();
        fs::write(
            prof_dir.join(format!("{}.json", legacy.id)),
            serde_json::to_string_pretty(&legacy).unwrap(),
        )
        .unwrap();
        let migrated = storage::list_profiles(&legacy_dir).unwrap();
        assert_eq!(migrated.len(), 1);
        assert_eq!(migrated[0].profile_revision, storage::CURRENT_PROFILE_REVISION);
        assert!(!migrated[0].unreal_config.skip_cooking_editor_content);
        assert!(!migrated[0].unreal_config.make_binary_config);
        assert_eq!(migrated[0].git_config.target_branch, "");
        let _ = fs::remove_dir_all(&legacy_dir);

        let server_cmd = unreal::build_uat_command_string(
            Path::new("C:\\UE_5.8"),
            Path::new("C:\\Projects\\MyGame\\MyGame.uproject"),
            &profile.unreal_config,
            Path::new("C:\\Builds\\MyGame_v0.1.0"),
            true,
        );
        assert!(server_cmd.contains("-server -noclient -serverplatform=Linux"));

        let ver = versioning::format_version(&profile.version_config);
        assert_eq!(ver, "0.1.0");
        let desc = versioning::format_steam_description(
            &profile.version_config,
            "MyGame",
            "main",
            "abc1234",
            "Shipping",
        );
        assert!(desc.contains("v0.1.0 (Build #1) | main@abc1234"));

        let vdf = steam::generate_vdf_preview(
            &profile.steam_config,
            None,
            &profile.id,
            &desc,
            Some(Path::new("C:\\Builds\\MyGame_v0.1.0")),
            "Win64",
            "Linux",
        );
        assert_eq!(vdf.app_vdf_name, "app_480000.vdf");
        assert!(vdf.app_vdf_content.contains("\"SetLive\"\t\t\"development\""));
        assert_eq!(vdf.depot_vdfs.len(), 1);
        assert!(vdf.depot_vdfs[0].1.contains("\"DepotID\"\t\t\"480001\""));

        // Test ZIP keeps original folder intact
        let zip_work = temp_dir("zip");
        let src_folder = zip_work.join("MyBuild");
        fs::create_dir_all(src_folder.join("Binaries")).unwrap();
        fs::write(src_folder.join("Binaries").join("Game.exe"), b"binary-data").unwrap();
        let zip_out = zip_work.join("MyBuild.zip");
        let zsize = output_mgr::compress_folder_to_zip(&src_folder, &zip_out, |_, _| {}).unwrap();
        assert!(zsize > 0);
        assert!(zip_out.exists());
        assert!(src_folder.join("Binaries").join("Game.exe").exists());
        let _ = fs::remove_dir_all(&zip_work);
    }

    #[test]
    #[ignore = "requires Unreal Engine and an IDE installed on the host; run with cargo test -- --ignored"]
    fn environment_discovery_smoke_check() {
        let engines = discovery::discover_unreal_engines(&[]);
        assert!(!engines.is_empty(), "Expected at least one UE install on host");
        let ides = discovery::discover_ides(&[]);
        assert!(!ides.is_empty(), "Expected Rider/VS/VSCode detected on host");
    }

    #[test]
    fn project_inspection_git_parse_and_retention() {
        assert_eq!(
            git_ops::parse_github_owner_repo("https://github.com/ExampleStudio/MyGameRepo.git"),
            Some("ExampleStudio/MyGameRepo".to_string())
        );
        assert_eq!(
            git_ops::parse_github_owner_repo("git@github.com:dev-user/my-repo.git"),
            Some("dev-user/my-repo".to_string())
        );

        let proj = temp_dir("uproj");
        fs::create_dir_all(proj.join("Config")).unwrap();
        fs::create_dir_all(proj.join("Source")).unwrap();
        fs::create_dir_all(proj.join("Content").join("Maps")).unwrap();
        fs::create_dir_all(proj.join("Saved").join("Autosaves")).unwrap();
        fs::create_dir_all(proj.join("Plugins").join("Core").join("SmashMaps").join("Content").join("Levels")).unwrap();

        let uproj_file = proj.join("MyGame.uproject");
        fs::write(&uproj_file, r#"{"FileVersion":3,"EngineAssociation":"5.8"}"#).unwrap();
        fs::write(proj.join("Config").join("DefaultEngine.ini"), "[/Script/EngineSettings.GameMapsSettings]\nGameDefaultMap=/Game/Maps/Title.Title\n").unwrap();
        fs::write(proj.join("Config").join("DefaultGame.ini"), "[/Script/EngineSettings.GeneralProjectSettings]\nProjectName=My Game\nProjectVersion=1.2.3\n").unwrap();
        fs::write(proj.join("Source").join("MyGame.Target.cs"), "public class MyGameTarget : TargetRules { public MyGameTarget(TargetInfo Target) : base(Target) { Type = TargetType.Game; } }").unwrap();
        fs::write(proj.join("Content").join("Maps").join("Title.umap"), b"umap").unwrap();
        fs::write(proj.join("Saved").join("Autosaves").join("Title_Auto1.umap"), b"ignored").unwrap();
        fs::write(proj.join("Plugins").join("Core").join("SmashMaps").join("SmashMaps.uplugin"), "{}").unwrap();
        fs::write(proj.join("Plugins").join("Core").join("SmashMaps").join("Content").join("Levels").join("Arena.umap"), b"umap").unwrap();

        let insp = discovery::inspect_uproject(&uproj_file.to_string_lossy()).unwrap();
        assert_eq!(insp.project_name, "MyGame");
        assert_eq!(insp.display_name, "My Game");
        assert_eq!(insp.engine_association, "5.8");
        assert_eq!(insp.ini_project_version, "1.2.3");
        assert!(insp.has_cpp_source);
        assert_eq!(insp.targets.len(), 1);
        assert_eq!(insp.targets[0].target_type, "Game");
        assert_eq!(insp.maps.len(), 2);
        assert!(insp.maps.iter().any(|m| m.package_path == "/Game/Maps/Title" && m.is_default_game_map));
        assert!(insp.maps.iter().any(|m| m.package_path == "/SmashMaps/Levels/Arena" && m.plugin_name.as_deref() == Some("SmashMaps")));

        let _ = fs::remove_dir_all(&proj);
    }

    fn run_test_git(cwd: &Path, args: &[&str]) {
        use std::process::Command;

        let out = Command::new("git")
            .current_dir(cwd)
            .args(args)
            .output()
            .expect("git command should run");
        assert!(
            out.status.success(),
            "git {:?} failed: {}",
            args,
            String::from_utf8_lossy(&out.stderr)
        );
    }

    fn setup_test_git_repo(tag: &str, initial_branch: &str) -> (PathBuf, PathBuf, PathBuf, PathBuf) {
        let root = temp_dir(tag);
        let bare_remote = root.join("remote.git");
        let seed_repo = root.join("seed");
        let clone_repo = root.join("clone");

        fs::create_dir_all(&bare_remote).unwrap();
        run_test_git(
            &bare_remote,
            &["init", "--bare", &format!("--initial-branch={initial_branch}")],
        );

        fs::create_dir_all(&seed_repo).unwrap();
        run_test_git(
            &seed_repo,
            &["init", &format!("--initial-branch={initial_branch}")],
        );
        run_test_git(&seed_repo, &["config", "user.name", "Test User"]);
        run_test_git(&seed_repo, &["config", "user.email", "test@example.com"]);
        fs::write(seed_repo.join("MyGame.uproject"), r#"{"FileVersion":3}"#).unwrap();
        run_test_git(&seed_repo, &["add", "."]);
        run_test_git(
            &seed_repo,
            &["commit", "-m", &format!("Initial {initial_branch} commit")],
        );
        run_test_git(
            &seed_repo,
            &["remote", "add", "origin", &bare_remote.to_string_lossy()],
        );
        run_test_git(&seed_repo, &["push", "-u", "origin", initial_branch]);
        run_test_git(
            &bare_remote,
            &["symbolic-ref", "HEAD", &format!("refs/heads/{initial_branch}")],
        );

        run_test_git(
            root.as_path(),
            &[
                "clone",
                &bare_remote.to_string_lossy(),
                &clone_repo.to_string_lossy(),
            ],
        );

        (root, bare_remote, seed_repo, clone_repo)
    }

    #[test]
    fn git_default_branch_detection_handles_develop_and_dangling_head() {
        use crate::models::{GitDirtyPolicy, GitProfileConfig, GitSyncMode, GitTargetMode};

        let (root, _bare_remote, seed_repo, clone_repo) =
            setup_test_git_repo("git_develop", "develop");

        // Simulate a stale/dangling origin/HEAD pointing to a deleted "main" branch
        run_test_git(
            &clone_repo,
            &["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"],
        );

        let inspected = git_ops::inspect_git_repo(&clone_repo).unwrap();
        assert_eq!(inspected.default_branch, "develop");

        let (_, synced) = git_ops::sync_remote_head_and_inspect(&clone_repo, None).unwrap();
        assert_eq!(synced.default_branch, "develop");

        // Now test when BOTH an old unused `main` branch and `develop` exist, while remote HEAD is `develop`
        run_test_git(&seed_repo, &["checkout", "-b", "main"]);
        fs::write(seed_repo.join("old.txt"), "legacy").unwrap();
        run_test_git(&seed_repo, &["add", "."]);
        run_test_git(&seed_repo, &["commit", "-m", "Old main commit"]);
        run_test_git(&seed_repo, &["push", "-u", "origin", "main"]);
        // Delete origin/HEAD locally so local has both refs/remotes/origin/main and refs/remotes/origin/develop
        run_test_git(&clone_repo, &["fetch", "--all", "--prune"]);
        run_test_git(&clone_repo, &["symbolic-ref", "-d", "refs/remotes/origin/HEAD"]);

        let (_, remote_resolved) = git_ops::sync_remote_head_and_inspect(&clone_repo, None).unwrap();
        assert_eq!(remote_resolved.default_branch, "develop");

        let commits = git_ops::list_commits(&clone_repo, "develop", 10).unwrap();
        assert_eq!(commits.len(), 1);
        assert_eq!(commits[0].subject, "Initial develop commit");

        let git_cfg = GitProfileConfig {
            enabled_in_pipeline: true,
            sync_mode: GitSyncMode::DirectSafe,
            worktree_path: String::new(),
            target_mode: GitTargetMode::DefaultBranch,
            target_branch: String::new(),
            target_commit: None,
            auto_pull: true,
            dirty_policy: GitDirtyPolicy::Abort,
            restore_branch_after_build: false,
            update_submodules: false,
            lfs_pull: false,
            tag_on_success: false,
            tag_pattern: crate::models::default_tag_pattern(),
            push_tag: false,
        };
        assert_eq!(
            git_ops::resolve_target_ref(&git_cfg, &remote_resolved.default_branch),
            "develop"
        );

        let ws = git_ops::sync_repository_for_build(
            &clone_repo.join("MyGame.uproject"),
            &git_cfg,
            "",
            "test",
            None,
            |_, _| {},
        )
        .unwrap();
        assert_eq!(ws.branch_label, "develop");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn theme_mode_onyx_roundtrips_in_settings() {
        use crate::models::ThemeMode;

        let dir = temp_dir("onyx_theme");
        let mut settings = storage::default_global_settings();
        settings.theme = ThemeMode::Onyx;
        storage::save_settings(&dir, &settings).unwrap();

        let loaded = storage::load_settings(&dir).unwrap();
        assert_eq!(loaded.theme, ThemeMode::Onyx);

        let serialized = serde_json::to_string(&loaded.theme).unwrap();
        assert_eq!(serialized, "\"onyx\"");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn git_inspect_ignores_optional_locks_and_sync_logs_lock_hint() {
        use crate::models::{GitDirtyPolicy, GitProfileConfig, GitSyncMode, GitTargetMode};

        let (root, _bare_remote, _seed_repo, clone_repo) =
            setup_test_git_repo("git_optional_locks", "main");

        // Rewrite tracked file with identical bytes to change mtime without changing contents
        std::thread::sleep(std::time::Duration::from_millis(30));
        fs::write(clone_repo.join("MyGame.uproject"), r#"{"FileVersion":3}"#).unwrap();

        let lock_path = clone_repo.join(".git").join("index.lock");
        assert!(!lock_path.exists());

        let inspected = git_ops::inspect_git_repo(&clone_repo).unwrap();
        assert!(inspected.is_git_repo);
        assert!(!inspected.is_dirty);
        assert!(!lock_path.exists());

        // Simulate an external/stale index.lock: inspect_git_repo still succeeds,
        // and sync_repository_for_build logs an actionable hint when checkout hits it.
        fs::write(&lock_path, b"").unwrap();
        let inspected_with_lock = git_ops::inspect_git_repo(&clone_repo).unwrap();
        assert!(inspected_with_lock.is_git_repo);

        let git_cfg = GitProfileConfig {
            enabled_in_pipeline: true,
            sync_mode: GitSyncMode::DirectSafe,
            worktree_path: String::new(),
            target_mode: GitTargetMode::DefaultBranch,
            target_branch: String::new(),
            target_commit: None,
            auto_pull: false,
            dirty_policy: GitDirtyPolicy::Abort,
            restore_branch_after_build: false,
            update_submodules: false,
            lfs_pull: false,
            tag_on_success: false,
            tag_pattern: crate::models::default_tag_pattern(),
            push_tag: false,
        };
        let mut logs: Vec<(String, String)> = Vec::new();
        let sync_res = git_ops::sync_repository_for_build(
            &clone_repo.join("MyGame.uproject"),
            &git_cfg,
            "",
            "test",
            None,
            |lvl, msg| logs.push((lvl.to_string(), msg.to_string())),
        );
        assert!(sync_res.is_err());
        assert!(logs
            .iter()
            .any(|(lvl, msg)| lvl == "warn" && msg.contains("index.lock")));

        let _ = fs::remove_dir_all(&root);
    }

    fn sample_history_entry(status: models::BuildStatus) -> BuildHistoryEntry {
        BuildHistoryEntry {
            id: "run-1".to_string(),
            profile_id: "p1".to_string(),
            profile_name: "Release".to_string(),
            project_name: "ShooterGame".to_string(),
            started_at: "2026-12-06T10:00:00Z".to_string(),
            finished_at: "2026-12-06T10:42:05Z".to_string(),
            duration_secs: 2525.0,
            author: "Spike".to_string(),
            git_branch: "main".to_string(),
            git_commit: "abcdef1234567890".to_string(),
            git_commit_subject: String::new(),
            version: "1.2.0".to_string(),
            build_number: 57,
            engine_version: "5.5".to_string(),
            platform: "Win64".to_string(),
            configuration: "Shipping".to_string(),
            output_path: String::new(),
            zip_path: None,
            output_size_bytes: 0,
            steam_uploaded: true,
            steam_app_id: Some("480000".to_string()),
            steam_build_id: Some("17654321".to_string()),
            steam_branch: Some("beta".to_string()),
            steam_preview: false,
            stages_executed: Vec::new(),
            status,
            error_message: None,
            log_file_path: String::new(),
            pinned: false,
            maps_used: Vec::new(),
            trigger: models::BuildTrigger {
                kind: models::BuildTriggerKind::Schedule,
                label: "Nightly".to_string(),
                schedule_id: None,
                commit: None,
            },
            config_variant: None,
        }
    }

    #[test]
    fn webhook_formatters_include_version_and_steam_build_id() {
        let entry = sample_history_entry(models::BuildStatus::Success);
        let notification =
            notifications::BuildNotification::finished(&entry, models::AppLanguage::PtBr);

        let discord = notifications::formatter_for(&models::WebhookProvider::Discord)
            .format(&notification, "<@&123>");
        assert_eq!(discord["content"], "<@&123>");
        let embed = &discord["embeds"][0];
        assert_eq!(embed["color"], 0x22C55E);
        assert!(embed["title"].as_str().unwrap().contains("ShooterGame v1.2.0 (#57)"));
        let discord_text = embed["fields"].to_string();
        assert!(discord_text.contains("17654321"));
        assert!(discord_text.contains("main @ abcdef1234"));
        assert!(discord_text.contains("42m 05s"));
        assert!(discord_text.contains("Agendamento · Nightly"));

        let slack = notifications::formatter_for(&models::WebhookProvider::Slack)
            .format(&notification, "");
        assert!(slack["text"].as_str().unwrap().contains("Build concluída"));
        assert!(slack["blocks"].to_string().contains("Steam BuildID"));

        let generic = notifications::formatter_for(&models::WebhookProvider::GenericJson)
            .format(&notification, "");
        assert_eq!(generic["event"], "build.succeeded");
        assert_eq!(generic["build"]["steamBuildId"], "17654321");
        assert_eq!(generic["build"]["buildNumber"], 57);
        assert!(generic["mention"].is_null());
    }

    #[test]
    fn webhook_failure_payload_carries_error_and_url_rules() {
        let mut entry = sample_history_entry(models::BuildStatus::Failed);
        entry.error_message = Some("Unreal BuildCookRun falhou com código 25.".to_string());
        entry.steam_build_id = None;
        let notification =
            notifications::BuildNotification::finished(&entry, models::AppLanguage::En);

        let discord = notifications::formatter_for(&models::WebhookProvider::Discord)
            .format(&notification, "");
        assert!(discord.get("content").is_none());
        assert_eq!(discord["embeds"][0]["color"], 0xEF4444);
        assert!(discord["embeds"][0]["description"]
            .as_str()
            .unwrap()
            .contains("código 25"));
        assert!(discord["embeds"][0]["title"].as_str().unwrap().contains("Build failed"));

        let generic = notifications::formatter_for(&models::WebhookProvider::GenericJson)
            .format(&notification, "");
        assert_eq!(generic["event"], "build.failed");
        assert!(generic["build"]["steamBuildId"].is_null());

        assert!(notifications::validate_webhook_url("https://discord.com/api/webhooks/1/abc").is_ok());
        assert!(notifications::validate_webhook_url("http://localhost:8080/hook").is_ok());
        assert!(notifications::validate_webhook_url("http://example.com/hook").is_err());
        assert!(notifications::validate_webhook_url("not a url").is_err());
        assert_eq!(
            vault::mask_webhook_url("https://hooks.slack.com/services/T000/B000/XYZW1234"),
            "hooks.slack.com/•••1234"
        );
    }

    #[test]
    fn notification_config_defaults_for_legacy_profiles() {
        let mut profile = storage::create_blank_profile("Legacy", "C:/Builds");
        let mut raw = serde_json::to_value(&profile).unwrap();
        raw.as_object_mut().unwrap().remove("notificationConfig");
        let parsed: BuildProfile = serde_json::from_value(raw).unwrap();
        assert!(!parsed.notification_config.enabled_in_pipeline);
        assert!(parsed.notification_config.targets.is_empty());

        profile.notification_config.targets.push(
            serde_json::from_value(serde_json::json!({ "id": "t1", "label": "Discord" })).unwrap(),
        );
        let target = &profile.notification_config.targets[0];
        assert_eq!(target.provider, models::WebhookProvider::Discord);
        assert!(target.enabled && target.notify_on_success && target.notify_on_failure);
        assert!(!target.notify_on_start && !target.notify_on_cancel);
    }
}
