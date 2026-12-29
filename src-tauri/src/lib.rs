mod app_updater;
mod build_compare;
mod build_queue;
mod build_scheduler;
mod build_packages;
mod build_sequences;
mod build_source;
mod changelog;
mod cloud_links;
mod cloud_storage;
mod config_variants;
mod discovery;
mod git_ops;
mod hooks;
mod http_client;
mod log_summary;
mod mcp;
mod models;
mod notifications;
mod output_mgr;
mod output_presets;
mod path_keys;
mod pipeline;
mod plan;
mod plugins;
mod preflight;
mod profile_import;
mod queue_dispatcher;
mod repo_config;
mod run_launcher;
mod run_version;
mod schedule_triggers;
mod services;
mod runner;
mod single_instance;
mod steam;
mod steam_live;
mod steam_session;
mod storage;
mod storage_targets;
#[cfg(test)]
mod test_repos;
mod tray_manager;
mod unreal;
mod vault;
mod version_history;
mod versioning;
mod window_state;

use models::{
    ArtifactCleanupResult, BuildHistoryEntry, BuildLogSummary, BuildProfile, CloudAccount,
    CloudAccountSecret, CloudAuthKind, CloudDriveRoot, CloudLinkInfo, CloudProviderKind,
    CloudRemoteFolder, DiscoveredUnrealProject, DiskVolumeInfo, EngineInstallation,
    GitBranchesSnapshot, GitCommitInfo, GitHubRepoSummary,
    GitRepoStatus, GitSubmoduleSyncResult, GlobalSecretsStatus, GlobalSettings,
    HubProjectQuickInfo, IdeInstallation,
    OutputLayoutPreview, PipelineActionMode, PreflightReport, ProfileImportPreview,
    ProfileSecretsInput, ProfileSecretsStatus, ProjectInspection, ProjectRepoConfigStatus,
    SteamSdkInfo, SteamSessionStatus, VdfPreview, VersionChoice, VersionOutlook, VersionPreview,
    WebhookMessagePreview, WebhookSecretStatus, WebhookTarget, WebhookTestResult,
};
use plugins::{DiscoveredPlugin, PluginInspection, PluginProfile};
use runner::ActiveRunControl;
use build_source::{BuildCopyStatus, ClearedCopies};
use services::{
    run_blocking, AppDataService, BuildCopyService, EnvironmentCatalog, EnvironmentSnapshot, HistoryService,
    PluginService, ProfileService, ProfilesRemoval, SettingsService, SourceContext, SteamReleaseService,
    SteamSessionService, VersionService,
};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, State};

pub(crate) struct AppState {
    pub(crate) data_dir: PathBuf,
    pub(crate) active_run: Mutex<Option<Arc<ActiveRunControl>>>,
    pub(crate) active_cpp_compiles: Arc<Mutex<HashSet<String>>>,
    pub(crate) environment: EnvironmentCatalog,
    pub(crate) allow_exit: std::sync::atomic::AtomicBool,
    pub(crate) tray_snapshot: Mutex<Option<serde_json::Value>>,
    pub(crate) active_prompt: Mutex<Option<tray_manager::TrayPromptPayload>>,
    pub(crate) active_notification: Mutex<Option<serde_json::Value>>,
    pub(crate) instance_guard: Mutex<Option<single_instance::SingleInstanceGuard>>,
    /// This launch started by erasing everything the app had saved.
    pub(crate) started_from_reset: bool,
}

impl AppState {
    pub(crate) fn profiles(&self) -> ProfileService {
        ProfileService::new(self.data_dir.clone())
    }

    pub(crate) fn settings(&self) -> SettingsService {
        SettingsService::new(self.data_dir.clone())
    }

    pub(crate) fn steam_sessions(&self) -> SteamSessionService {
        SteamSessionService::new(self.data_dir.clone())
    }

    pub(crate) fn steam_releases(&self) -> SteamReleaseService {
        SteamReleaseService::new(self.data_dir.clone())
    }

    pub(crate) fn history(&self) -> HistoryService {
        HistoryService::new(self.data_dir.clone())
    }

    pub(crate) fn plugins(&self) -> PluginService {
        PluginService::new(self.data_dir.clone())
    }

    pub(crate) fn build_copies(&self) -> BuildCopyService {
        BuildCopyService::new(self.data_dir.clone())
    }

    pub(crate) fn app_data(&self) -> AppDataService {
        AppDataService::new(self.data_dir.clone())
    }

    pub(crate) fn versions(&self) -> VersionService {
        VersionService::new(self.data_dir.clone())
    }

    pub(crate) fn has_active_run(&self) -> bool {
        self.active_run
            .lock()
            .map(|g| g.is_some())
            .unwrap_or(false)
    }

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

fn optional_pat(pat: &str) -> Option<&str> {
    if pat.trim().is_empty() {
        None
    } else {
        Some(pat)
    }
}

#[tauri::command]
async fn get_global_settings(state: State<'_, AppState>) -> Result<GlobalSettings, String> {
    let settings = state.settings();
    run_blocking(move || settings.load()).await
}

#[tauri::command]
async fn save_global_settings(app: AppHandle, settings: GlobalSettings) -> Result<GlobalSettings, String> {
    services::settings::save_and_apply(&app, settings).await
}

#[tauri::command]
async fn get_global_secrets_status(
    state: State<'_, AppState>,
) -> Result<GlobalSecretsStatus, String> {
    let data_dir = state.data_dir.clone();
    run_blocking(move || vault::get_global_secrets_status(&data_dir)).await
}

#[tauri::command]
async fn set_github_pat(
    state: State<'_, AppState>,
    pat: String,
) -> Result<GlobalSecretsStatus, String> {
    let data_dir = state.data_dir.clone();
    run_blocking(move || vault::set_github_pat(&data_dir, pat)).await
}

#[tauri::command]
async fn get_profile_secrets_status(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<ProfileSecretsStatus, String> {
    let data_dir = state.data_dir.clone();
    run_blocking(move || vault::get_profile_secrets_status(&data_dir, &profile_id)).await
}

#[tauri::command]
async fn update_profile_secrets(
    state: State<'_, AppState>,
    profile_id: String,
    input: ProfileSecretsInput,
) -> Result<ProfileSecretsStatus, String> {
    let data_dir = state.data_dir.clone();
    run_blocking(move || vault::update_profile_secrets(&data_dir, &profile_id, input)).await
}

#[tauri::command]
async fn get_webhook_secrets_status(
    state: State<'_, AppState>,
    profile_id: String,
    target_ids: Vec<String>,
) -> Result<Vec<WebhookSecretStatus>, String> {
    let data_dir = state.data_dir.clone();
    run_blocking(move || vault::get_webhook_secrets_status(&data_dir, &profile_id, &target_ids))
        .await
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
    run_blocking(move || vault::set_webhook_url(&data_dir, &profile_id, &target_id, &url)).await
}

#[tauri::command]
async fn inspect_cloud_link(
    state: State<'_, AppState>,
    profile: BuildProfile,
    custom_override: Option<String>,
) -> Result<Option<CloudLinkInfo>, String> {
    let settings_service = state.settings();
    run_blocking(move || {
        let targets = settings_service
            .load()
            .map(|s| s.storage_targets)
            .unwrap_or_default();
        Ok(cloud_links::detect_profile_cloud_link(
            &profile,
            &targets,
            custom_override.as_deref(),
        ))
    })
    .await
}

#[tauri::command]
async fn preview_webhook_message(
    state: State<'_, AppState>,
    profile: BuildProfile,
    target: WebhookTarget,
    event: String,
) -> Result<WebhookMessagePreview, String> {
    let settings_service = state.settings();
    run_blocking(move || {
        let settings = settings_service.load()?;
        let cloud_link =
            cloud_links::detect_profile_cloud_link(&profile, &settings.storage_targets, None);
        let ev = notifications::BuildNotificationEvent::from_preview_key(&event);
        let notification = notifications::BuildNotification::preview_sample(
            &profile,
            ev,
            &settings.author_display_name,
            settings.language,
            cloud_link,
        );
        Ok(notifications::build_preview(&notification, &target))
    })
    .await
}

#[tauri::command]
async fn test_webhook(
    state: State<'_, AppState>,
    profile: BuildProfile,
    target_id: String,
    preview_event: Option<String>,
) -> Result<WebhookTestResult, String> {
    let data_dir = state.data_dir.clone();
    let settings_service = state.settings();
    let prof = profile.clone();
    let (settings, cloud_link) = run_blocking(move || {
        let s = settings_service.load()?;
        let cloud = cloud_links::detect_profile_cloud_link(&prof, &s.storage_targets, None);
        Ok((s, cloud))
    })
    .await?;
    let ev = preview_event
        .as_deref()
        .map(notifications::BuildNotificationEvent::from_preview_key)
        .unwrap_or(notifications::BuildNotificationEvent::Test);
    let notification = notifications::BuildNotification::preview_sample(
        &profile,
        ev,
        &settings.author_display_name,
        settings.language.clone(),
        cloud_link,
    );
    Ok(notifications::send_test_notification(&data_dir, &profile, &target_id, &notification).await)
}

#[tauri::command]
async fn discover_engines(state: State<'_, AppState>) -> Result<Vec<EngineInstallation>, String> {
    state.environment.engines().await
}

#[tauri::command]
async fn discover_ides(state: State<'_, AppState>) -> Result<Vec<IdeInstallation>, String> {
    state.environment.ides().await
}

#[tauri::command]
async fn rescan_environment(state: State<'_, AppState>) -> Result<EnvironmentSnapshot, String> {
    state.environment.rescan().await
}

#[tauri::command]
async fn inspect_project(uproject_path: String) -> Result<ProjectInspection, String> {
    run_blocking(move || discovery::inspect_uproject(&uproject_path)).await
}

#[tauri::command]
async fn inspect_hub_project_quick(uproject_path: String) -> Result<HubProjectQuickInfo, String> {
    run_blocking(move || discovery::inspect_hub_project_quick(&uproject_path)).await
}

#[tauri::command]
async fn inspect_project_repo_config(
    profile: BuildProfile,
) -> Result<ProjectRepoConfigStatus, String> {
    run_blocking(move || Ok(repo_config::inspect_repo_config_status(&profile))).await
}

#[tauri::command]
async fn save_project_repo_config(
    state: State<'_, AppState>,
    mut profile: BuildProfile,
    save_preset_for_config: bool,
) -> Result<ProjectRepoConfigStatus, String> {
    let data_dir = state.data_dir.clone();
    run_blocking(move || {
        let history = storage::load_history(&data_dir).unwrap_or_default();
        if let Some(ledger) = versioning::build_ledger_from_history(&profile, &history) {
            profile.version_config.version_ledger = Some(ledger);
        }
        repo_config::save_profile_to_repo_config(&profile, save_preset_for_config)
    })
    .await
}

#[tauri::command]
async fn reset_project_to_repo_config(
    state: State<'_, AppState>,
    profile: BuildProfile,
    preset_name: Option<String>,
) -> Result<BuildProfile, String> {
    let data_dir = state.data_dir.clone();
    run_blocking(move || repo_config::reset_profile_to_repo(&data_dir, profile, preset_name)).await
}

#[tauri::command]
async fn inspect_steam_sdk(sdk_path: String) -> Result<SteamSdkInfo, String> {
    run_blocking(move || Ok(discovery::inspect_steam_sdk(&sdk_path))).await
}

#[tauri::command]
async fn list_steam_sessions(
    state: State<'_, AppState>,
) -> Result<HashMap<String, SteamSessionStatus>, String> {
    let sessions = state.steam_sessions();
    run_blocking(move || sessions.statuses()).await
}

#[tauri::command]
async fn reuse_steam_account(
    state: State<'_, AppState>,
    profile_id: String,
    source_profile_id: String,
) -> Result<(), String> {
    let sessions = state.steam_sessions();
    run_blocking(move || sessions.reuse_account(&profile_id, &source_profile_id)).await
}

#[tauri::command]
async fn list_profiles(state: State<'_, AppState>) -> Result<Vec<BuildProfile>, String> {
    let profiles = state.profiles();
    run_blocking(move || profiles.list_or_seed()).await
}

#[tauri::command]
async fn create_profile(
    state: State<'_, AppState>,
    name: String,
) -> Result<BuildProfile, String> {
    let profiles = state.profiles();
    run_blocking(move || profiles.create(&name)).await
}

#[tauri::command]
async fn save_profile(
    state: State<'_, AppState>,
    profile: BuildProfile,
) -> Result<BuildProfile, String> {
    let profiles = state.profiles();
    run_blocking(move || profiles.save(profile)).await
}

#[tauri::command]
async fn duplicate_profile(
    state: State<'_, AppState>,
    profile_id: String,
    new_name: String,
) -> Result<BuildProfile, String> {
    let profiles = state.profiles();
    run_blocking(move || profiles.duplicate(&profile_id, new_name)).await
}

#[tauri::command]
async fn delete_profiles(
    state: State<'_, AppState>,
    profile_ids: Vec<String>,
) -> Result<ProfilesRemoval, String> {
    let profiles = state.profiles();
    run_blocking(move || profiles.delete_many(&profile_ids)).await
}

#[tauri::command]
async fn reset_app_data(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if state.has_active_run() {
        return Err(
            "Há uma build ou envio em andamento. Espere terminar para apagar os dados.".to_string(),
        );
    }
    let app_data = state.app_data();
    run_blocking(move || app_data.request_reset()).await?;
    state
        .allow_exit
        .store(true, std::sync::atomic::Ordering::SeqCst);
    app.request_restart();
    Ok(())
}

#[tauri::command]
async fn export_profile_json(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<String, String> {
    let profiles = state.profiles();
    run_blocking(move || profiles.export_json(&profile_id)).await
}

#[tauri::command]
async fn import_profile_json(
    state: State<'_, AppState>,
    raw_json: String,
) -> Result<BuildProfile, String> {
    let profiles = state.profiles();
    run_blocking(move || profiles.import_json(&raw_json)).await
}

#[tauri::command]
async fn preview_profile_import(
    state: State<'_, AppState>,
    raw_json: String,
) -> Result<ProfileImportPreview, String> {
    let data_dir = state.data_dir.clone();
    run_blocking(move || profile_import::preview_import(&data_dir, &raw_json)).await
}

#[tauri::command]
async fn write_text_file(path: String, content: String) -> Result<(), String> {
    run_blocking(move || {
        fs::write(&path, content).map_err(|e| format!("Erro gravando arquivo {path}: {e}"))
    })
    .await
}

#[tauri::command]
async fn read_text_file(path: String) -> Result<String, String> {
    run_blocking(move || {
        fs::read_to_string(&path).map_err(|e| format!("Erro lendo arquivo {path}: {e}"))
    })
    .await
}

#[tauri::command]
async fn git_inspect_repo(project_dir: String) -> Result<GitRepoStatus, String> {
    run_blocking(move || git_ops::inspect_git_repo(Path::new(&project_dir))).await
}

#[tauri::command]
async fn git_list_branches_fast(project_dir: String) -> Result<GitBranchesSnapshot, String> {
    run_blocking(move || git_ops::inspect_git_branches_fast(Path::new(&project_dir))).await
}

#[tauri::command]
async fn git_sync_remote_head(
    state: State<'_, AppState>,
    repo_dir: String,
) -> Result<GitRepoStatus, String> {
    let data_dir = state.data_dir.clone();
    run_blocking(move || {
        let pat = vault::get_github_pat(&data_dir).unwrap_or_default();
        let (_, status) =
            git_ops::sync_remote_head_and_inspect(Path::new(&repo_dir), optional_pat(&pat))?;
        Ok(status)
    })
    .await
}

#[tauri::command]
async fn git_fetch(state: State<'_, AppState>, repo_dir: String) -> Result<String, String> {
    let data_dir = state.data_dir.clone();
    run_blocking(move || {
        let pat = vault::get_github_pat(&data_dir).unwrap_or_default();
        git_ops::fetch_remote(Path::new(&repo_dir), optional_pat(&pat))
    })
    .await
}

#[tauri::command]
async fn git_checkout_branch(
    state: State<'_, AppState>,
    repo_dir: String,
    branch: String,
) -> Result<GitRepoStatus, String> {
    let data_dir = state.data_dir.clone();
    run_blocking(move || {
        let pat = vault::get_github_pat(&data_dir).unwrap_or_default();
        git_ops::checkout_branch(Path::new(&repo_dir), &branch, optional_pat(&pat))
    })
    .await
}

#[tauri::command]
async fn git_sync_submodules(
    state: State<'_, AppState>,
    repo_dir: String,
) -> Result<GitSubmoduleSyncResult, String> {
    let data_dir = state.data_dir.clone();
    run_blocking(move || {
        let pat = vault::get_github_pat(&data_dir).unwrap_or_default();
        git_ops::sync_submodules_now(Path::new(&repo_dir), optional_pat(&pat))
    })
    .await
}

#[tauri::command]
async fn git_build_copy_status(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<BuildCopyStatus, String> {
    let build_copies = state.build_copies();
    run_blocking(move || build_copies.status(&profile_id)).await
}

#[tauri::command]
async fn git_remove_build_copy(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<BuildCopyStatus, String> {
    if state.has_active_run() {
        return Err("Espere a build atual terminar para apagar a pasta de build.".to_string());
    }
    let build_copies = state.build_copies();
    run_blocking(move || build_copies.remove(&profile_id)).await
}

/// Deletes the copies left by older versions and by builds that were cut short.
#[tauri::command]
async fn git_clear_leftover_copies(app: AppHandle, state: State<'_, AppState>) -> Result<ClearedCopies, String> {
    let build_copies = state.build_copies();
    run_blocking(move || build_copies.clear_leftovers(&|| !app.state::<AppState>().has_active_run())).await
}

#[tauri::command]
async fn get_version_outlook(
    state: State<'_, AppState>,
    profile: BuildProfile,
    refresh: bool,
) -> Result<VersionOutlook, String> {
    let versions = state.versions();
    run_blocking(move || versions.outlook(&profile, refresh)).await
}

#[tauri::command]
async fn preview_version_choice(
    state: State<'_, AppState>,
    profile: BuildProfile,
    choice: VersionChoice,
) -> Result<VersionPreview, String> {
    let versions = state.versions();
    run_blocking(move || versions.preview(&profile, &choice)).await
}

#[tauri::command]
async fn git_list_commits(
    repo_dir: String,
    branch_or_ref: String,
    limit: usize,
) -> Result<Vec<GitCommitInfo>, String> {
    run_blocking(move || git_ops::list_commits(Path::new(&repo_dir), &branch_or_ref, limit)).await
}

#[tauri::command]
async fn github_fetch_summary(
    state: State<'_, AppState>,
    owner_repo: String,
) -> Result<GitHubRepoSummary, String> {
    let data_dir = state.data_dir.clone();
    let pat = run_blocking(move || Ok(vault::get_github_pat(&data_dir).unwrap_or_default())).await?;
    git_ops::fetch_github_summary(&owner_repo, optional_pat(&pat)).await
}

#[tauri::command]
async fn preview_output_paths(
    profile: BuildProfile,
    project_name: String,
    branch: String,
    short_commit: String,
) -> Result<(String, String), String> {
    let source = SourceContext {
        project_name: &project_name,
        branch: &branch,
        short_commit: &short_commit,
    };
    Ok(services::previews::output_paths(&profile, source))
}

#[tauri::command]
async fn preview_output_layout(
    profile: BuildProfile,
    project_name: String,
    branch: String,
    short_commit: String,
) -> Result<OutputLayoutPreview, String> {
    let source = SourceContext {
        project_name: &project_name,
        branch: &branch,
        short_commit: &short_commit,
    };
    Ok(services::previews::output_layout_preview(&profile, source))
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
    let engines = state.environment.engines().await?;
    let source = SourceContext {
        project_name: &project_name,
        branch: &branch,
        short_commit: &short_commit,
    };
    services::previews::unreal_command(&engines, &profile, &project_association, source)
}

#[tauri::command]
async fn preview_steam_vdf(
    state: State<'_, AppState>,
    profile: BuildProfile,
    project_name: String,
    branch: String,
    short_commit: String,
) -> Result<VdfPreview, String> {
    let settings_service = state.settings();
    run_blocking(move || {
        let settings = settings_service.load()?;
        let source = SourceContext {
            project_name: &project_name,
            branch: &branch,
            short_commit: &short_commit,
        };
        Ok(services::previews::steam_vdf(&settings, &profile, source))
    })
    .await
}

#[tauri::command]
async fn discover_unreal_projects(
    state: State<'_, AppState>,
    extra_roots: Vec<String>,
) -> Result<Vec<DiscoveredUnrealProject>, String> {
    let engines = state.environment.engines().await?;
    run_blocking(move || Ok(discovery::discover_unreal_projects(&engines, &extra_roots))).await
}

#[tauri::command]
async fn connect_google_drive_oauth(
    state: State<'_, AppState>,
    label: String,
    client_id: String,
    client_secret: String,
) -> Result<CloudAccount, String> {
    let data_dir = state.data_dir.clone();
    let settings_service = state.settings();
    run_blocking(move || {
        let (secret, probe) =
            cloud_storage::google_drive::run_google_oauth_flow(&client_id, &client_secret)?;
        let now = chrono::Utc::now().to_rfc3339();
        let id = uuid::Uuid::new_v4().to_string();
        let display_label = if label.trim().is_empty() {
            if !probe.email.is_empty() {
                format!("Google Drive ({})", probe.email)
            } else {
                "Google Drive".to_string()
            }
        } else {
            label.trim().to_string()
        };
        let account = CloudAccount {
            id: id.clone(),
            provider: CloudProviderKind::GoogleDrive,
            auth_kind: CloudAuthKind::GoogleOAuth,
            label: display_label,
            email: probe.email,
            quota_used_bytes: probe.quota_used_bytes,
            quota_limit_bytes: probe.quota_limit_bytes,
            shared_drives_count: probe.shared_drives_count,
            connected_at: now.clone(),
            last_verified_at: Some(now),
        };
        vault::set_cloud_account_secret(&data_dir, &id, secret)?;
        let mut settings = settings_service.load()?;
        if !client_id.trim().is_empty() {
            settings.google_oauth_client_id = client_id.trim().to_string();
        }
        settings.cloud_accounts.push(account.clone());
        settings_service.persist(&settings)?;
        Ok(account)
    })
    .await
}

#[tauri::command]
async fn connect_google_drive_service_account(
    state: State<'_, AppState>,
    label: String,
    raw_json: String,
) -> Result<CloudAccount, String> {
    let data_dir = state.data_dir.clone();
    let settings_service = state.settings();
    run_blocking(move || {
        let email_hint = cloud_storage::google_drive::parse_service_account_email(&raw_json)?;
        let secret = CloudAccountSecret {
            client_id: String::new(),
            client_secret: String::new(),
            refresh_token: String::new(),
            service_account_json: raw_json.trim().to_string(),
        };
        let provider = cloud_storage::google_drive::GoogleDriveStorageProvider;
        let probe = provider.probe_with_kind(CloudAuthKind::GoogleServiceAccount, &secret)?;
        let now = chrono::Utc::now().to_rfc3339();
        let id = uuid::Uuid::new_v4().to_string();
        let email = if probe.email.is_empty() {
            email_hint
        } else {
            probe.email
        };
        let display_label = if label.trim().is_empty() {
            "Google Workspace (Service Account)".to_string()
        } else {
            label.trim().to_string()
        };
        let account = CloudAccount {
            id: id.clone(),
            provider: CloudProviderKind::GoogleDrive,
            auth_kind: CloudAuthKind::GoogleServiceAccount,
            label: display_label,
            email,
            quota_used_bytes: probe.quota_used_bytes,
            quota_limit_bytes: probe.quota_limit_bytes,
            shared_drives_count: probe.shared_drives_count,
            connected_at: now.clone(),
            last_verified_at: Some(now),
        };
        vault::set_cloud_account_secret(&data_dir, &id, secret)?;
        let mut settings = settings_service.load()?;
        settings.cloud_accounts.push(account.clone());
        settings_service.persist(&settings)?;
        Ok(account)
    })
    .await
}

#[tauri::command]
async fn test_cloud_account(
    state: State<'_, AppState>,
    account_id: String,
) -> Result<CloudAccount, String> {
    let data_dir = state.data_dir.clone();
    let settings_service = state.settings();
    run_blocking(move || {
        let mut settings = settings_service.load()?;
        let idx = settings
            .cloud_accounts
            .iter()
            .position(|a| a.id == account_id)
            .ok_or_else(|| "Conta de nuvem não encontrada.".to_string())?;
        let account = settings.cloud_accounts[idx].clone();
        let secret = vault::get_cloud_account_secret(&data_dir, &account.id)?
            .ok_or_else(|| "Credenciais da conta não encontradas no Cofre DPAPI.".to_string())?;
        let provider = cloud_storage::provider_for(account.provider)?;
        let probe = provider.probe_account(&account, &secret)?;
        let updated = CloudAccount {
            email: if probe.email.is_empty() {
                account.email
            } else {
                probe.email
            },
            quota_used_bytes: probe.quota_used_bytes,
            quota_limit_bytes: probe.quota_limit_bytes,
            shared_drives_count: probe.shared_drives_count,
            last_verified_at: Some(chrono::Utc::now().to_rfc3339()),
            ..account
        };
        settings.cloud_accounts[idx] = updated.clone();
        settings_service.persist(&settings)?;
        Ok(updated)
    })
    .await
}

#[tauri::command]
async fn remove_cloud_account(
    state: State<'_, AppState>,
    account_id: String,
) -> Result<GlobalSettings, String> {
    let data_dir = state.data_dir.clone();
    let settings_service = state.settings();
    run_blocking(move || {
        let _ = vault::delete_cloud_account_secret(&data_dir, &account_id);
        let mut settings = settings_service.load()?;
        settings.cloud_accounts.retain(|a| a.id != account_id);
        settings_service.persist(&settings)?;
        Ok(settings)
    })
    .await
}

#[tauri::command]
async fn list_cloud_drives(
    state: State<'_, AppState>,
    account_id: String,
) -> Result<Vec<CloudDriveRoot>, String> {
    let data_dir = state.data_dir.clone();
    let settings_service = state.settings();
    run_blocking(move || {
        let settings = settings_service.load()?;
        let account = settings
            .cloud_accounts
            .iter()
            .find(|a| a.id == account_id)
            .ok_or_else(|| "Conta de nuvem não encontrada.".to_string())?
            .clone();
        let secret = vault::get_cloud_account_secret(&data_dir, &account.id)?
            .ok_or_else(|| "Credenciais da conta não encontradas no Cofre DPAPI.".to_string())?;
        let provider = cloud_storage::provider_for(account.provider)?;
        provider.list_drives(&account, &secret)
    })
    .await
}

#[tauri::command]
async fn list_cloud_folders(
    state: State<'_, AppState>,
    account_id: String,
    drive_id: Option<String>,
    parent_folder_id: String,
) -> Result<Vec<CloudRemoteFolder>, String> {
    let data_dir = state.data_dir.clone();
    let settings_service = state.settings();
    run_blocking(move || {
        let settings = settings_service.load()?;
        let account = settings
            .cloud_accounts
            .iter()
            .find(|a| a.id == account_id)
            .ok_or_else(|| "Conta de nuvem não encontrada.".to_string())?
            .clone();
        let secret = vault::get_cloud_account_secret(&data_dir, &account.id)?
            .ok_or_else(|| "Credenciais da conta não encontradas no Cofre DPAPI.".to_string())?;
        let provider = cloud_storage::provider_for(account.provider)?;
        provider.list_folders(&account, &secret, drive_id.as_deref(), &parent_folder_id)
    })
    .await
}

#[tauri::command]
async fn create_cloud_folder(
    state: State<'_, AppState>,
    account_id: String,
    drive_id: Option<String>,
    parent_folder_id: String,
    name: String,
) -> Result<CloudRemoteFolder, String> {
    let data_dir = state.data_dir.clone();
    let settings_service = state.settings();
    run_blocking(move || {
        let settings = settings_service.load()?;
        let account = settings
            .cloud_accounts
            .iter()
            .find(|a| a.id == account_id)
            .ok_or_else(|| "Conta de nuvem não encontrada.".to_string())?
            .clone();
        let secret = vault::get_cloud_account_secret(&data_dir, &account.id)?
            .ok_or_else(|| "Credenciais da conta não encontradas no Cofre DPAPI.".to_string())?;
        let provider = cloud_storage::provider_for(account.provider)?;
        provider.create_folder(
            &account,
            &secret,
            drive_id.as_deref(),
            &parent_folder_id,
            &name,
        )
    })
    .await
}

#[tauri::command]
async fn resolve_cloud_folder_trail(
    state: State<'_, AppState>,
    account_id: String,
    drive_id: Option<String>,
    drive_name: String,
    folder_id: String,
) -> Result<Vec<models::CloudFolderBreadcrumb>, String> {
    let data_dir = state.data_dir.clone();
    let settings_service = state.settings();
    run_blocking(move || {
        let settings = settings_service.load()?;
        let account = settings
            .cloud_accounts
            .iter()
            .find(|a| a.id == account_id)
            .ok_or_else(|| "Conta de nuvem não encontrada.".to_string())?
            .clone();
        let secret = vault::get_cloud_account_secret(&data_dir, &account.id)?
            .ok_or_else(|| "Credenciais da conta não encontradas no Cofre DPAPI.".to_string())?;
        let provider = cloud_storage::provider_for(account.provider)?;
        provider.resolve_folder_trail(
            &account,
            &secret,
            drive_id.as_deref(),
            &drive_name,
            &folder_id,
        )
    })
    .await
}

#[tauri::command]
async fn list_system_fonts() -> Result<Vec<String>, String> {
    run_blocking(move || Ok(discovery::discover_system_fonts())).await
}

#[tauri::command]
async fn open_in_unreal_editor(
    state: State<'_, AppState>,
    uproject_path: String,
    engine_id_override: Option<String>,
) -> Result<(), String> {
    let engines = state.environment.engines().await?;
    run_blocking(move || {
        let inspection = discovery::inspect_uproject(&uproject_path)?;
        let engine = unreal::resolve_engine_for_project(
            &engines,
            engine_id_override.as_deref(),
            &inspection.engine_association,
        )
        .ok_or_else(|| unreal::engine_not_found_message(&inspection.engine_association))?;
        unreal::launch_unreal_editor(Path::new(&engine.install_dir), Path::new(&uproject_path))
    })
    .await
}

#[tauri::command]
async fn compile_project_cpp(
    app: AppHandle,
    state: State<'_, AppState>,
    profile_id: String,
    uproject_path: String,
    engine_id_override: Option<String>,
    open_after_compile: bool,
    only_if_needed: bool,
) -> Result<bool, String> {
    let engines = state.environment.engines().await?;
    let active_set = Arc::clone(&state.active_cpp_compiles);
    let profile_id_check = profile_id.clone();

    let prep = run_blocking(move || {
        let inspection = discovery::inspect_uproject(&uproject_path)?;
        let engine = unreal::resolve_engine_for_project(
            &engines,
            engine_id_override.as_deref(),
            &inspection.engine_association,
        )
        .ok_or_else(|| unreal::engine_not_found_message(&inspection.engine_association))?
        .clone();

        if !inspection.has_cpp_source {
            if only_if_needed {
                if open_after_compile {
                    unreal::launch_unreal_editor(
                        Path::new(&engine.install_dir),
                        Path::new(&uproject_path),
                    )?;
                }
                return Ok(None);
            }
            return Err("Este projeto não possui pasta Source/ (somente Blueprint).".to_string());
        }

        if only_if_needed
            && !unreal::project_needs_cpp_compile(Path::new(&inspection.project_dir), true)
        {
            if open_after_compile {
                unreal::launch_unreal_editor(
                    Path::new(&engine.install_dir),
                    Path::new(&uproject_path),
                )?;
            }
            return Ok(None);
        }

        let target_name = unreal::resolve_editor_target_name(&inspection);
        let project_name = if inspection.display_name.trim().is_empty() {
            inspection.project_name.clone()
        } else {
            inspection.display_name.clone()
        };
        Ok(Some((engine.install_dir, uproject_path, project_name, target_name)))
    })
    .await?;

    let Some((engine_dir, uproject_path, project_name, target_name)) = prep else {
        return Ok(false);
    };

    {
        let mut guard = active_set
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if guard.contains(&profile_id_check) {
            return Err("Este projeto já está compilando C++ em segundo plano.".to_string());
        }
        guard.insert(profile_id_check.clone());
    }

    let active_cleanup = Arc::clone(&active_set);
    std::thread::spawn(move || {
        let _ = unreal::compile_editor_cpp_blocking(
            &app,
            Path::new(&engine_dir),
            Path::new(&uproject_path),
            &profile_id,
            &project_name,
            &target_name,
            open_after_compile,
        );
        let mut guard = active_cleanup
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        guard.remove(&profile_id);
    });

    Ok(true)
}

#[tauri::command]
async fn open_in_ide(
    state: State<'_, AppState>,
    uproject_path: String,
    ide_id: String,
) -> Result<(), String> {
    let ides = state.environment.ides().await?;
    run_blocking(move || {
        let ide = ides
            .iter()
            .find(|i| i.id == ide_id)
            .ok_or_else(|| "IDE selecionada não encontrada.".to_string())?;
        let inspection = discovery::inspect_uproject(&uproject_path)?;
        unreal::launch_ide_for_project(ide, &inspection)
    })
    .await
}

#[tauri::command]
async fn open_folder_in_explorer(path: String) -> Result<(), String> {
    run_blocking(move || {
        let p = Path::new(&path);
        if !p.exists() {
            return Err(format!("Caminho não existe: {path}"));
        }
        let mut cmd = std::process::Command::new("explorer.exe");
        if p.is_file() {
            cmd.arg("/select,").arg(p);
        } else {
            cmd.arg(p);
        }
        cmd.spawn()
            .map_err(|e| format!("Falha abrindo Explorer: {e}"))?;
        Ok(())
    })
    .await
}

#[tauri::command]
async fn open_git_bash(path: String) -> Result<(), String> {
    run_blocking(move || git_ops::launch_git_bash(Path::new(&path))).await
}

#[tauri::command]
async fn sync_version_ini_now(
    uproject_path: String,
    version_str: String,
) -> Result<bool, String> {
    run_blocking(move || {
        let project_dir = Path::new(&uproject_path)
            .parent()
            .ok_or_else(|| "Caminho de projeto inválido".to_string())?;
        versioning::update_default_game_ini_version(project_dir, &version_str)
    })
    .await
}

#[tauri::command]
async fn start_pipeline(
    app: AppHandle,
    profile: BuildProfile,
    mode: PipelineActionMode,
    source: Option<models::BuildSource>,
    overrides: Option<models::ScheduleBuildOverrides>,
) -> Result<String, String> {
    services::runs::start(
        app,
        services::runs::RunRequest {
            profile,
            mode,
            source,
            trigger: models::BuildTrigger::manual(),
            persist_profile: true,
            overrides: overrides.unwrap_or_default(),
        },
    )
    .await
}

#[tauri::command]
async fn run_build_steps(
    app: AppHandle,
    profile_id: String,
    steps: Vec<models::BuildStep>,
    name: Option<String>,
    overrides: Option<models::ScheduleBuildOverrides>,
) -> Result<models::RunReceipt, String> {
    services::runs::start_click(
        app,
        profile_id,
        services::runs::ClickTarget::Steps { steps, name: name.unwrap_or_default() },
        overrides.unwrap_or_default(),
        models::BuildTrigger::manual(),
    )
    .await
}

#[tauri::command]
async fn run_build_sequence(
    app: AppHandle,
    profile_id: String,
    sequence_id: String,
    overrides: Option<models::ScheduleBuildOverrides>,
) -> Result<models::RunReceipt, String> {
    services::runs::start_click(
        app,
        profile_id,
        services::runs::ClickTarget::Sequence { id: sequence_id },
        overrides.unwrap_or_default(),
        models::BuildTrigger::manual(),
    )
    .await
}

#[tauri::command]
async fn retry_build(app: AppHandle, entry_id: String) -> Result<models::RunReceipt, String> {
    services::runs::retry(app, entry_id, models::BuildTrigger::manual()).await
}

#[tauri::command]
async fn list_plugins(state: State<'_, AppState>) -> Result<Vec<PluginProfile>, String> {
    let plugins = state.plugins();
    run_blocking(move || plugins.list()).await
}

#[tauri::command]
async fn add_plugin(state: State<'_, AppState>, uplugin_path: String) -> Result<PluginProfile, String> {
    let plugins = state.plugins();
    run_blocking(move || plugins.add(&uplugin_path)).await
}

#[tauri::command]
async fn save_plugin(state: State<'_, AppState>, plugin: PluginProfile) -> Result<PluginProfile, String> {
    let plugins = state.plugins();
    run_blocking(move || plugins.save(plugin)).await
}

#[tauri::command]
async fn remove_plugins(
    state: State<'_, AppState>,
    plugin_ids: Vec<String>,
) -> Result<Vec<PluginProfile>, String> {
    let plugins = state.plugins();
    run_blocking(move || plugins.remove(&plugin_ids)).await
}

#[tauri::command]
async fn inspect_plugin(uplugin_path: String) -> Result<PluginInspection, String> {
    run_blocking(move || plugins::inspect_plugin(Path::new(&uplugin_path))).await
}

#[tauri::command]
async fn discover_plugins(app: AppHandle, extra_roots: Vec<String>) -> Result<Vec<DiscoveredPlugin>, String> {
    services::plugins::discover(app, extra_roots).await
}

#[tauri::command]
async fn preview_plugin_output(app: AppHandle, plugin_id: String, engine_id: String) -> Result<String, String> {
    services::plugins::preview_output(app, plugin_id, engine_id).await
}

#[tauri::command]
async fn package_plugin(
    app: AppHandle,
    plugin_id: String,
    engine_ids: Vec<String>,
) -> Result<models::RunReceipt, String> {
    services::plugins::package(app, plugin_id, engine_ids, models::BuildTrigger::manual()).await
}

#[tauri::command]
fn cancel_pipeline(app: AppHandle, only_current: Option<bool>) -> Result<(), String> {
    services::runs::cancel(&app, only_current.unwrap_or(false))
}

#[tauri::command]
fn send_steam_guard_input(state: State<AppState>, code: String) -> Result<(), String> {
    services::runs::send_steam_guard_input(&state, &code)
}

#[tauri::command]
fn is_pipeline_running(state: State<AppState>) -> bool {
    state.has_active_run()
}

#[tauri::command]
async fn list_packaged_builds(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<Vec<models::PackagedBuild>, String> {
    let history = state.history();
    run_blocking(move || history.packages(&profile_id)).await
}

#[tauri::command]
async fn list_cloud_packages(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<Vec<models::PackagedBuild>, String> {
    let history = state.history();
    run_blocking(move || history.cloud_packages(&profile_id)).await
}

#[tauri::command]
async fn set_steam_publisher_key(
    state: State<'_, AppState>,
    key: String,
    app_id: String,
) -> Result<GlobalSecretsStatus, String> {
    let releases = state.steam_releases();
    run_blocking(move || releases.save_key(&key, &app_id)).await
}

#[tauri::command]
async fn release_build_to_default(
    state: State<'_, AppState>,
    entry_id: String,
) -> Result<Vec<BuildHistoryEntry>, String> {
    let releases = state.steam_releases();
    run_blocking(move || releases.release(&entry_id)).await
}

#[tauri::command]
async fn confirm_build_on_default(
    state: State<'_, AppState>,
    entry_id: String,
) -> Result<Vec<BuildHistoryEntry>, String> {
    let releases = state.steam_releases();
    run_blocking(move || releases.confirm(&entry_id)).await
}

#[tauri::command]
async fn list_build_history(state: State<'_, AppState>) -> Result<Vec<BuildHistoryEntry>, String> {
    let history = state.history();
    run_blocking(move || history.list()).await
}

#[tauri::command]
async fn delete_history_entry(
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<BuildHistoryEntry>, String> {
    let history = state.history();
    run_blocking(move || history.delete_entry(&id)).await
}

#[tauri::command]
async fn clear_build_history(state: State<'_, AppState>) -> Result<(), String> {
    let history = state.history();
    run_blocking(move || history.clear()).await
}

#[tauri::command]
async fn toggle_pin_history_entry(
    state: State<'_, AppState>,
    id: String,
    pinned: bool,
) -> Result<Vec<BuildHistoryEntry>, String> {
    let history = state.history();
    run_blocking(move || history.set_pinned(&id, pinned)).await
}

#[tauri::command]
async fn get_disk_volume_info(
    state: State<'_, AppState>,
    root_path: String,
) -> Result<DiskVolumeInfo, String> {
    let history = state.history();
    run_blocking(move || Ok(history.disk_volume_info(&root_path))).await
}

#[tauri::command]
async fn delete_build_artifacts(
    state: State<'_, AppState>,
    ids: Vec<String>,
) -> Result<ArtifactCleanupResult, String> {
    let history = state.history();
    run_blocking(move || history.delete_artifacts(&ids)).await
}

#[tauri::command]
async fn read_build_log_file(log_path: String) -> Result<String, String> {
    run_blocking(move || services::history::read_log_file(&log_path)).await
}

#[tauri::command]
async fn run_preflight_check(
    state: State<'_, AppState>,
    profile: BuildProfile,
    mode: PipelineActionMode,
    source: Option<models::BuildSource>,
) -> Result<PreflightReport, String> {
    services::runs::preflight(state.data_dir.clone(), profile, mode, source).await
}

#[tauri::command]
async fn summarize_build_log(log_path: String) -> Result<BuildLogSummary, String> {
    run_blocking(move || services::history::summarize_log_file(&log_path)).await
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
    if std::env::args().any(|a| a == mcp::BRIDGE_FLAG) {
        std::process::exit(mcp::run_bridge());
    }
    let launch_in_tray = std::env::args().any(|a| a == "--tray");
    let instance_guard = match single_instance::acquire_or_notify(launch_in_tray) {
        single_instance::InstanceAcquisition::Primary(g) => g,
        single_instance::InstanceAcquisition::Delegated => return,
    };

    let data_dir = storage::get_data_dir();
    let started_from_reset = AppDataService::new(data_dir.clone()).finish_pending_reset();
    if started_from_reset {
        let _ = tray_manager::apply_windows_autostart(false);
    }
    let state = AppState {
        environment: EnvironmentCatalog::new(data_dir.clone()),
        data_dir,
        active_run: Mutex::new(None),
        active_cpp_compiles: Arc::new(Mutex::new(HashSet::new())),
        allow_exit: std::sync::atomic::AtomicBool::new(false),
        tray_snapshot: Mutex::new(None),
        active_prompt: Mutex::new(None),
        active_notification: Mutex::new(None),
        instance_guard: Mutex::new(Some(instance_guard)),
        started_from_reset,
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
            let settings = storage::load_settings(&data_dir)
                .unwrap_or_else(|_| storage::default_global_settings());
            app.manage(mcp::McpHost::new(&data_dir, &settings));
            app.manage(window_state::WindowStateStore::load(data_dir));
            build_scheduler::start_scheduler(app.handle().clone());
            tray_manager::setup_tray_and_windows(app)?;
            app.state::<mcp::McpHost>().start(app.handle());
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
            inspect_cloud_link,
            preview_webhook_message,
            test_webhook,
            discover_engines,
            discover_ides,
            discover_unreal_projects,
            list_system_fonts,
            connect_google_drive_oauth,
            connect_google_drive_service_account,
            test_cloud_account,
            remove_cloud_account,
            list_cloud_drives,
            list_cloud_folders,
            create_cloud_folder,
            resolve_cloud_folder_trail,
            rescan_environment,
            inspect_project,
            inspect_hub_project_quick,
            inspect_project_repo_config,
            save_project_repo_config,
            reset_project_to_repo_config,
            inspect_steam_sdk,
            list_steam_sessions,
            reuse_steam_account,
            list_profiles,
            create_profile,
            save_profile,
            duplicate_profile,
            delete_profiles,
            reset_app_data,
            export_profile_json,
            import_profile_json,
            preview_profile_import,
            write_text_file,
            read_text_file,
            git_inspect_repo,
            git_list_branches_fast,
            git_sync_remote_head,
            git_fetch,
            git_checkout_branch,
            git_sync_submodules,
            git_build_copy_status,
            git_remove_build_copy,
            git_clear_leftover_copies,
            get_version_outlook,
            preview_version_choice,
            git_list_commits,
            github_fetch_summary,
            preview_output_paths,
            preview_output_layout,
            preview_unreal_command,
            preview_steam_vdf,
            open_in_unreal_editor,
            compile_project_cpp,
            open_in_ide,
            open_folder_in_explorer,
            open_git_bash,
            sync_version_ini_now,
            start_pipeline,
            run_build_steps,
            run_build_sequence,
            retry_build,
            list_plugins,
            add_plugin,
            save_plugin,
            remove_plugins,
            inspect_plugin,
            discover_plugins,
            preview_plugin_output,
            package_plugin,
            list_packaged_builds,
            list_cloud_packages,
            set_steam_publisher_key,
            release_build_to_default,
            confirm_build_on_default,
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
            mcp::get_mcp_status,
            mcp::list_mcp_audit,
            mcp::resolve_mcp_approval,
            mcp::list_mcp_clients,
            mcp::install_mcp_client,
            output_presets::list_output_presets,
            storage_targets::detect_storage_targets,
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
    use uuid::Uuid;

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

        let env = storage::build_export_envelope_signed(&saved, None);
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

    #[derive(Default)]
    struct RecordedLog {
        lines: Vec<(String, String)>,
    }

    impl build_source::SyncObserver for RecordedLog {
        fn log(&mut self, level: &str, message: &str) {
            self.lines.push((level.to_string(), message.to_string()));
        }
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
            sync_mode: GitSyncMode::Automatic,
            worktree_path: String::new(),
            keep_build_copy: false,
            follow_checkout: false,
            target_mode: GitTargetMode::DefaultBranch,
            target_branch: String::new(),
            target_commit: None,
            auto_pull: true,
            dirty_policy: GitDirtyPolicy::Abort,
            restore_branch_after_build: false,
            lfs_pull: false,
            tag_on_success: false,
            tag_pattern: crate::models::default_tag_pattern(),
            push_tag: false,
        };
        assert_eq!(
            build_source::resolve_target_ref(&git_cfg, &remote_resolved.default_branch),
            "develop"
        );

        let ws = build_source::sync_repository_for_build(
            &build_source::BuildSourceRequest {
                uproject_path: &clone_repo.join("MyGame.uproject"),
                config: &git_cfg,
                build_copy: build_source::BuildCopyLocation::resolve("", "", "MyGame", "test"),
                pat: None,
                pinned_commit: None,
            },
            &mut RecordedLog::default(),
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

        let (root, _bare_remote, seed_repo, clone_repo) =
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
            sync_mode: GitSyncMode::Automatic,
            worktree_path: String::new(),
            keep_build_copy: false,
            follow_checkout: false,
            target_mode: GitTargetMode::DefaultBranch,
            target_branch: String::new(),
            target_commit: None,
            auto_pull: true,
            dirty_policy: GitDirtyPolicy::Abort,
            restore_branch_after_build: false,
            lfs_pull: false,
            tag_on_success: false,
            tag_pattern: crate::models::default_tag_pattern(),
            push_tag: false,
        };
        fs::write(seed_repo.join("new.txt"), "newer").unwrap();
        run_test_git(&seed_repo, &["add", "."]);
        run_test_git(&seed_repo, &["commit", "-m", "Newer main commit"]);
        run_test_git(&seed_repo, &["push", "origin", "main"]);
        let mut logs = RecordedLog::default();
        let sync_res = build_source::sync_repository_for_build(
            &build_source::BuildSourceRequest {
                uproject_path: &clone_repo.join("MyGame.uproject"),
                config: &git_cfg,
                build_copy: build_source::BuildCopyLocation::resolve("", "", "MyGame", "test"),
                pat: None,
                pinned_commit: None,
            },
            &mut logs,
        );
        assert!(sync_res.is_err());
        assert!(logs
            .lines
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
            copies: Vec::new(),
            cloud_uploads: Vec::new(),
            batch: None,
            steam_target_branch: None,
            steam_live: None,
            source_entry_id: None,
            request: None,
        }
    }

    fn sample_webhook_target(
        provider: models::WebhookProvider,
        mention: &str,
    ) -> models::WebhookTarget {
        models::WebhookTarget {
            id: "t1".to_string(),
            label: "Test".to_string(),
            provider,
            enabled: true,
            notify_on_start: false,
            notify_on_success: true,
            notify_on_failure: true,
            notify_on_cancel: false,
            mention: mention.to_string(),
            template: models::WebhookMessageTemplate::default(),
        }
    }

    #[test]
    fn webhook_formatters_include_version_and_steam_build_id() {
        let entry = sample_history_entry(models::BuildStatus::Success);
        let notification =
            notifications::BuildNotification::finished(&entry, models::AppLanguage::PtBr);

        let discord_target = sample_webhook_target(models::WebhookProvider::Discord, "<@&123>");
        let discord = notifications::formatter_for(&models::WebhookProvider::Discord)
            .format(&notification, &discord_target);
        assert_eq!(discord["content"], "<@&123>");
        let embed = &discord["embeds"][0];
        assert_eq!(embed["color"], 0x22C55E);
        assert!(embed["title"].as_str().unwrap().contains("ShooterGame v1.2.0 (#57)"));
        let discord_text = embed["fields"].to_string();
        assert!(discord_text.contains("17654321"));
        assert!(discord_text.contains("main @ abcdef1234"));
        assert!(discord_text.contains("42m 05s"));
        assert!(discord_text.contains("Agendamento · Nightly"));

        let slack_target = sample_webhook_target(models::WebhookProvider::Slack, "");
        let slack = notifications::formatter_for(&models::WebhookProvider::Slack)
            .format(&notification, &slack_target);
        assert!(slack["text"].as_str().unwrap().contains("Build concluída"));
        assert!(slack["blocks"].to_string().contains("Steam BuildID"));

        let generic_target = sample_webhook_target(models::WebhookProvider::GenericJson, "");
        let generic = notifications::formatter_for(&models::WebhookProvider::GenericJson)
            .format(&notification, &generic_target);
        assert_eq!(generic["event"], "build.succeeded");
        assert_eq!(generic["build"]["steamBuildId"], "17654321");
        assert_eq!(generic["build"]["buildNumber"], 57);
        assert!(generic["mention"].is_null());
    }

    #[test]
    fn webhook_tells_when_the_default_branch_is_still_missing_the_build() {
        let mut entry = sample_history_entry(models::BuildStatus::Success);
        entry.steam_branch = None;
        entry.steam_target_branch = Some("default".to_string());
        entry.steam_live = Some(models::SteamLiveStatus::Manual);
        let branch = |language| {
            notifications::BuildNotification::finished(&entry, language).steam_branch.unwrap()
        };
        assert_eq!(branch(models::AppLanguage::PtBr), "default (falta publicar na Steam)");
        assert_eq!(branch(models::AppLanguage::En), "default (not published on Steam yet)");
    }

    #[test]
    fn webhook_failure_payload_carries_error_and_url_rules() {
        let mut entry = sample_history_entry(models::BuildStatus::Failed);
        entry.error_message = Some("Unreal BuildCookRun falhou com código 25.".to_string());
        entry.steam_build_id = None;
        let notification =
            notifications::BuildNotification::finished(&entry, models::AppLanguage::En);

        let discord_target = sample_webhook_target(models::WebhookProvider::Discord, "");
        let discord = notifications::formatter_for(&models::WebhookProvider::Discord)
            .format(&notification, &discord_target);
        assert!(discord.get("content").is_none());
        assert_eq!(discord["embeds"][0]["color"], 0xEF4444);
        assert!(discord["embeds"][0]["description"]
            .as_str()
            .unwrap()
            .contains("código 25"));
        assert!(discord["embeds"][0]["title"].as_str().unwrap().contains("Build failed"));

        let generic_target = sample_webhook_target(models::WebhookProvider::GenericJson, "");
        let generic = notifications::formatter_for(&models::WebhookProvider::GenericJson)
            .format(&notification, &generic_target);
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
