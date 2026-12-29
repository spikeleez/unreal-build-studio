use crate::models::{
    AppLanguage, AutomationConfig, BuildConfiguration, BuildHistoryEntry, BuildProfile,
    BuildQueueSnapshot, BuildSchedule, CloseBehavior,
    ExportedProfileEnvelope, GitDirtyPolicy, GitProfileConfig, GitSyncMode, GitTargetMode,
    GlobalSettings, MapSelectionMode, NotificationConfig, NotificationMode,
    NotificationSoundPreset, OutputConfig, OutputDateFormat, OutputPlatformFormat,
    OutputRetentionPolicy, ProfileAccentColor, ProjectRunConfig, SidebarMode,
    SteamConfig, SteamDepotConfig, SteamFileMapping, ThemeMode, UnrealBuildConfig, UpdateChannel,
    VersionConfig,
};
use crate::window_state::WindowGeometryMap;
use chrono::Utc;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use uuid::Uuid;

static HISTORY_LOCK: Mutex<()> = Mutex::new(());

pub fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("data");
    let tmp_path = path.with_file_name(format!("{file_name}.tmp"));
    fs::write(&tmp_path, bytes)?;
    if let Err(err) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }
    Ok(())
}

fn quarantine_corrupt_file(path: &Path) -> Option<PathBuf> {
    let file_name = path.file_name()?.to_str()?;
    let stamp = Utc::now().format("%Y%m%d-%H%M%S");
    let backup = path.with_file_name(format!("{file_name}.corrupt-{stamp}"));
    fs::rename(path, &backup).ok().map(|_| backup)
}

pub fn get_data_dir() -> PathBuf {
    let base = std::env::var("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            std::env::var("USERPROFILE")
                .map(|p| PathBuf::from(p).join("AppData").join("Roaming"))
                .unwrap_or_else(|_| PathBuf::from("."))
        });
    base.join("UnrealBuildStudio")
}

pub fn get_profiles_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("profiles")
}

pub fn get_logs_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("logs")
}

fn default_builds_root() -> String {
    std::env::var("USERPROFILE")
        .map(|p| PathBuf::from(p).join("UnrealSteamBuilds").to_string_lossy().to_string())
        .unwrap_or_else(|_| "C:\\UnrealSteamBuilds".to_string())
}

pub(crate) fn default_worktree_root() -> String {
    std::env::var("USERPROFILE")
        .map(|p| {
            PathBuf::from(p)
                .join("UnrealSteamWorktrees")
                .to_string_lossy()
                .to_string()
        })
        .unwrap_or_else(|_| "C:\\UnrealSteamWorktrees".to_string())
}

fn detect_initial_steam_sdk() -> String {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(user_profile) = std::env::var("USERPROFILE") {
        let up = PathBuf::from(&user_profile);
        candidates.push(up.join("Desktop").join("Steam SDK"));
        candidates.push(up.join("Desktop").join("sdk"));
        candidates.push(up.join("Documents").join("Steam SDK"));
        candidates.push(up.join("Documents").join("sdk"));
    }
    candidates.push(PathBuf::from("C:\\SteamworksSDK"));
    candidates.push(PathBuf::from("C:\\SDKs\\Steamworks"));
    candidates.push(PathBuf::from("C:\\sdk"));

    for root in candidates {
        if root
            .join("tools")
            .join("ContentBuilder")
            .join("builder")
            .join("steamcmd.exe")
            .exists()
        {
            return root.to_string_lossy().to_string();
        }
    }
    String::new()
}

pub fn default_global_settings() -> GlobalSettings {
    let username = std::env::var("USERNAME").unwrap_or_else(|_| "Developer".to_string());
    GlobalSettings {
        default_steam_sdk_path: detect_initial_steam_sdk(),
        custom_engines: Vec::new(),
        custom_ides: Vec::new(),
        default_builds_root: default_builds_root(),
        default_worktree_root: default_worktree_root(),
        active_profile_id: None,
        author_display_name: username,
        compact_logs: false,
        auto_scroll_logs: true,
        max_history_entries: 200,
        theme: ThemeMode::Dark,
        language: AppLanguage::PtBr,
        confirm_before_exit_while_running: true,
        notify_on_complete: true,
        update_channel: UpdateChannel::Stable,
        close_behavior: CloseBehavior::Ask,
        launch_on_startup: false,
        start_in_tray: false,
        auto_check_updates: true,
        auto_download_updates: true,
        auto_install_on_exit: true,
        sidebar_mode: SidebarMode::Expanded,
        has_completed_welcome: false,
        last_seen_app_version: String::new(),
        author_role: String::new(),
        sign_exported_profiles: true,
        notification_mode: NotificationMode::BannerAndSound,
        notification_sound_preset: NotificationSoundPreset::Chime,
        notification_volume: 75,
        notify_on_stage_complete: true,
        notify_on_success: true,
        notify_on_failure: true,
        notify_sound_when_focused: true,
        notify_banner_when_focused: false,
        engine_order: Vec::new(),
        hidden_engines: Vec::new(),
        app_accent: ProfileAccentColor::Mint,
        particles: crate::models::ParticleSettings::default(),
        appearance: crate::models::AppearanceSettings::default(),
        mcp: crate::models::McpSettings::default(),
        output_channels: crate::models::default_output_channels(),
        storage_targets: Vec::new(),
        auto_compile_cpp_on_editor_launch: true,
        has_completed_auto_discovery: false,
        cloud_accounts: Vec::new(),
        google_oauth_client_id: String::new(),
    }
}

pub fn load_settings(data_dir: &Path) -> Result<GlobalSettings, String> {
    fs::create_dir_all(data_dir).map_err(|e| format!("Erro criando pasta AppData: {e}"))?;
    let path = data_dir.join("app_settings.json");
    if !path.exists() {
        let def = default_global_settings();
        save_settings(data_dir, &def)?;
        return Ok(def);
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Erro lendo configurações: {e}"))?;
    let has_explicit_mode = raw.contains("\"notificationMode\"");
    let mut parsed = match serde_json::from_str::<GlobalSettings>(&raw) {
        Ok(parsed) => parsed,
        Err(_) => {
            quarantine_corrupt_file(&path);
            let mut def = default_global_settings();
            def.has_completed_welcome = true;
            save_settings(data_dir, &def)?;
            return Ok(def);
        }
    };
    if !has_explicit_mode && !parsed.notify_on_complete {
        parsed.notification_mode = NotificationMode::Off;
    }
    Ok(parsed)
}

pub fn save_settings(data_dir: &Path, settings: &GlobalSettings) -> Result<(), String> {
    fs::create_dir_all(data_dir).map_err(|e| format!("Erro criando pasta AppData: {e}"))?;
    let path = data_dir.join("app_settings.json");
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Erro serializando configurações: {e}"))?;
    write_atomic(&path, json.as_bytes()).map_err(|e| format!("Erro salvando configurações: {e}"))
}

pub const CURRENT_PROFILE_REVISION: u32 = 3;

pub(crate) fn migrate_profile(profile: &mut BuildProfile) -> bool {
    if profile.profile_revision >= CURRENT_PROFILE_REVISION {
        return false;
    }
    if profile.profile_revision < 1 {
        // Legacy v0 profiles had skip_cooking_editor_content=true and make_binary_config=true
        // enabled by default, which causes Unreal NeverCook failures on /Engine/Editor* refs.
        profile.unreal_config.skip_cooking_editor_content = false;
        profile.unreal_config.make_binary_config = false;
        if profile.git_config.target_mode == GitTargetMode::DefaultBranch
            && profile.git_config.target_branch.trim() == "main"
        {
            profile.git_config.target_branch.clear();
        }
    }
    if profile.profile_revision < 2 {
        crate::output_mgr::split_stage_from_version_tokens(&mut profile.output_config);
    }
    if profile.profile_revision < 3 {
        crate::build_sequences::seed_run_config(profile);
    }
    profile.profile_revision = CURRENT_PROFILE_REVISION;
    true
}

pub fn create_blank_profile(name: &str, builds_root: &str) -> BuildProfile {
    let now = Utc::now().to_rfc3339();
    let id = Uuid::new_v4().to_string();
    BuildProfile {
        id: id.clone(),
        name: name.to_string(),
        description: String::new(),
        profile_revision: CURRENT_PROFILE_REVISION,
        accent_color: ProfileAccentColor::Mint,
        created_at: now.clone(),
        updated_at: now,
        signed_by: None,
        signed_at: None,
        uproject_path: String::new(),
        engine_id_override: None,
        preferred_ide_id: None,
        git_config: GitProfileConfig {
            enabled_in_pipeline: true,
            sync_mode: GitSyncMode::Automatic,
            worktree_path: String::new(),
            keep_build_copy: false,
            follow_checkout: true,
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
        },
        version_config: VersionConfig {
            major: 0,
            minor: 1,
            patch: 0,
            build_number: 1,
            pre_release: String::new(),
            auto_increment_build: true,
            sync_to_default_game_ini: true,
            version_template: "{major}.{minor}.{patch}".to_string(),
            steam_desc_template: "v{version} (Build #{build}) | {branch}@{shortCommit}".to_string(),
            release_notes: String::new(),
            smart_increment_mode: crate::models::SmartIncrementMode::BuildOnly,
            skip_failed_builds: true,
            version_ledger: None,
        },
        unreal_config: UnrealBuildConfig {
            enabled_in_pipeline: true,
            platform: "Win64".to_string(),
            configuration: BuildConfiguration::Shipping,
            configurations: Vec::new(),
            target_name: String::new(),
            distribution: false,
            build_server_also: false,
            server_platform: "Linux".to_string(),
            server_configuration: BuildConfiguration::Shipping,
            server_target_name: String::new(),
            map_selection_mode: MapSelectionMode::IniDefault,
            selected_maps: Vec::new(),
            step_build: true,
            step_cook: true,
            step_stage: true,
            step_package: true,
            step_archive: true,
            pak: true,
            iostore: true,
            compressed: true,
            make_binary_config: false,
            prereqs: true,
            no_bootstrap_exe: false,
            crash_reporter: false,
            clean: false,
            incremental_cook: false,
            iterative_deploy: false,
            no_clean_stage: false,
            fast_cook: false,
            no_debug_info: true,
            separate_debug_info: false,
            map_file: false,
            skip_cooking_editor_content: false,
            ignore_cook_errors: false,
            ignore_light_map_errors: false,
            cook_partial_gc: false,
            noxge: true,
            unattended: true,
            utf8_output: true,
            zen_store: false,
            cultures_to_cook: String::new(),
            i18n_preset: String::new(),
            sign_pak_key_file: String::new(),
            package_encryption_key_file: String::new(),
            cmdline: String::new(),
            ubt_args: String::new(),
            additional_build_options: String::new(),
            additional_cooker_options: String::new(),
            additional_pak_options: String::new(),
            config_variant: String::new(),
        },
        output_config: OutputConfig {
            output_root_dir: builds_root.to_string(),
            folder_name_pattern: "{ProjectName}_{Config}_v{Version}-{Stage}".to_string(),
            retention_policy: OutputRetentionPolicy::KeepLastN,
            keep_last_count: 3,
            create_zip: false,
            delete_folder_after_zip: true,
            zip_name_pattern: "{FolderName}.zip".to_string(),
            zip_output_dir: String::new(),
            organize_builds: false,
            organization_pattern: crate::models::default_organization_pattern(),
            date_format: OutputDateFormat::DdMmYyyy,
            platform_format: OutputPlatformFormat::Unreal,
            channel: String::new(),
            storage_target_ids: Vec::new(),
            cloud_target: crate::models::CloudUploadTarget::default(),
        },
        steam_config: SteamConfig {
            enabled_in_pipeline: true,
            steam_sdk_path_override: String::new(),
            app_id: String::new(),
            preview_only: false,
            set_live_branch: String::new(),
            content_root: String::new(),
            build_output_path: String::new(),
            local_content_server_path: String::new(),
            verbose: true,
            remove_steam_app_id_txt: true,
            depots: vec![SteamDepotConfig {
                id: Uuid::new_v4().to_string(),
                enabled: true,
                label: "Windows Client (Principal)".to_string(),
                depot_id: String::new(),
                source_target: "client".to_string(),
                content_root_override: String::new(),
                file_mappings: vec![SteamFileMapping {
                    local_path: "*".to_string(),
                    depot_path: ".".to_string(),
                    recursive: true,
                }],
                file_exclusions: vec!["*.pdb".to_string()],
                install_script: String::new(),
                file_properties: Vec::new(),
            }],
        },
        automation: AutomationConfig::default(),
        notification_config: NotificationConfig::default(),
        run_config: ProjectRunConfig::default(),
    }
}

pub fn list_profiles(data_dir: &Path) -> Result<Vec<BuildProfile>, String> {
    let dir = get_profiles_dir(data_dir);
    fs::create_dir_all(&dir).map_err(|e| format!("Erro criando a pasta dos projetos: {e}"))?;
    let mut profiles = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| format!("Erro listando os projetos: {e}"))? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) == Some("json") {
            if let Ok(raw) = fs::read_to_string(&path) {
                if let Ok(mut p) = serde_json::from_str::<BuildProfile>(&raw) {
                    if migrate_profile(&mut p) {
                        if let Ok(updated_json) = serde_json::to_string_pretty(&p) {
                            let _ = write_atomic(&path, updated_json.as_bytes());
                        }
                    }
                    profiles.push(p);
                }
            }
        }
    }
    profiles.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(profiles)
}

pub fn save_profile(data_dir: &Path, mut profile: BuildProfile) -> Result<BuildProfile, String> {
    let dir = get_profiles_dir(data_dir);
    fs::create_dir_all(&dir).map_err(|e| format!("Erro criando a pasta dos projetos: {e}"))?;
    if profile.id.trim().is_empty() {
        profile.id = Uuid::new_v4().to_string();
    }
    if profile.profile_revision == 0 {
        profile.profile_revision = CURRENT_PROFILE_REVISION;
    } else {
        migrate_profile(&mut profile);
    }
    profile.updated_at = Utc::now().to_rfc3339();
    if profile.created_at.trim().is_empty() {
        profile.created_at = profile.updated_at.clone();
    }
    let path = dir.join(format!("{}.json", profile.id));
    let json = serde_json::to_string_pretty(&profile)
        .map_err(|e| format!("Erro serializando o projeto: {e}"))?;
    write_atomic(&path, json.as_bytes()).map_err(|e| format!("Erro salvando o projeto: {e}"))?;
    Ok(profile)
}

pub fn get_profile(data_dir: &Path, profile_id: &str) -> Result<BuildProfile, String> {
    let path = get_profiles_dir(data_dir).join(format!("{profile_id}.json"));
    let raw = fs::read_to_string(&path).map_err(|_| "Projeto não encontrado".to_string())?;
    let mut profile =
        serde_json::from_str::<BuildProfile>(&raw).map_err(|e| format!("Projeto inválido: {e}"))?;
    if migrate_profile(&mut profile) {
        if let Ok(updated_json) = serde_json::to_string_pretty(&profile) {
            let _ = write_atomic(&path, updated_json.as_bytes());
        }
    }
    Ok(profile)
}

pub fn delete_profile(data_dir: &Path, profile_id: &str) -> Result<(), String> {
    let path = get_profiles_dir(data_dir).join(format!("{profile_id}.json"));
    if path.exists() {
        fs::remove_file(path).map_err(|e| format!("Erro removendo o projeto: {e}"))?;
    }
    Ok(())
}

pub fn build_export_envelope_signed(
    profile: &BuildProfile,
    settings: Option<&GlobalSettings>,
) -> ExportedProfileEnvelope {
    let exported_at = Utc::now().to_rfc3339();
    let (exported_by, exported_by_role) = match settings {
        Some(cfg) if cfg.sign_exported_profiles && !cfg.author_display_name.trim().is_empty() => {
            let name = Some(cfg.author_display_name.trim().to_string());
            let role = if cfg.author_role.trim().is_empty() {
                None
            } else {
                Some(cfg.author_role.trim().to_string())
            };
            (name, role)
        }
        _ => (None, None),
    };
    let mut exported_profile = profile.clone();
    if exported_by.is_some() {
        exported_profile.signed_by = exported_by.clone();
        exported_profile.signed_at = Some(exported_at.clone());
    }
    ExportedProfileEnvelope {
        schema_version: 1,
        exported_at,
        app: "Unreal Build Studio".to_string(),
        exported_by,
        exported_by_role,
        note: "Credenciais sigilosas (Steam Username/Password, GitHub PAT, senhas de assinatura e URLs de webhook) foram omitidas por segurança e devem ser preenchidas localmente em cada máquina.".to_string(),
        required_local_secrets: vec![
            "steamUsername".to_string(),
            "steamPassword".to_string(),
            "pakSignPassword".to_string(),
            "webhookUrls".to_string(),
        ],
        profile: exported_profile,
    }
}

pub fn parse_imported_profile(raw_json: &str) -> Result<BuildProfile, String> {
    let mut profile = if let Ok(env) = serde_json::from_str::<ExportedProfileEnvelope>(raw_json) {
        let mut p = env.profile;
        if p.signed_by.is_none() && env.exported_by.is_some() {
            p.signed_by = env.exported_by;
            p.signed_at = Some(env.exported_at);
        }
        p
    } else {
        serde_json::from_str::<BuildProfile>(raw_json)
            .map_err(|e| format!("Arquivo de configuração inválido: {e}"))?
    };

    migrate_profile(&mut profile);

    let now = Utc::now().to_rfc3339();
    profile.id = Uuid::new_v4().to_string();
    profile.created_at = now.clone();
    profile.updated_at = now;
    if !profile.name.ends_with("(Importado)") {
        profile.name = format!("{} (Importado)", profile.name);
    }
    Ok(profile)
}

fn history_path(data_dir: &Path) -> PathBuf {
    data_dir.join("build_history.json")
}

fn read_history_unlocked(data_dir: &Path) -> Result<Vec<BuildHistoryEntry>, String> {
    let path = history_path(data_dir);
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Erro lendo histórico: {e}"))?;
    let mut entries = match serde_json::from_str::<Vec<BuildHistoryEntry>>(&raw) {
        Ok(entries) => entries,
        Err(e) => {
            if quarantine_corrupt_file(&path).is_some() {
                Vec::new()
            } else {
                return Err(format!("Erro parseando histórico: {e}"));
            }
        }
    };
    entries.sort_by(|a, b| b.started_at.cmp(&a.started_at));
    Ok(entries)
}

fn write_history_unlocked(data_dir: &Path, entries: &[BuildHistoryEntry]) -> Result<(), String> {
    fs::create_dir_all(data_dir).map_err(|e| format!("Erro criando pasta AppData: {e}"))?;
    let json = serde_json::to_string_pretty(entries)
        .map_err(|e| format!("Erro serializando histórico: {e}"))?;
    write_atomic(&history_path(data_dir), json.as_bytes())
        .map_err(|e| format!("Erro salvando histórico: {e}"))
}

fn remove_entry_log(entry: &BuildHistoryEntry) {
    if !entry.log_file_path.is_empty() {
        let _ = fs::remove_file(&entry.log_file_path);
    }
}

pub fn load_history(data_dir: &Path) -> Result<Vec<BuildHistoryEntry>, String> {
    let _guard = HISTORY_LOCK.lock().map_err(|_| "Histórico bloqueado".to_string())?;
    read_history_unlocked(data_dir)
}

pub fn modify_history<F, R>(data_dir: &Path, mutate: F) -> Result<R, String>
where
    F: FnOnce(&mut Vec<BuildHistoryEntry>) -> R,
{
    let _guard = HISTORY_LOCK.lock().map_err(|_| "Histórico bloqueado".to_string())?;
    let mut entries = read_history_unlocked(data_dir)?;
    let result = mutate(&mut entries);
    write_history_unlocked(data_dir, &entries)?;
    Ok(result)
}

pub fn trim_history(entries: &mut Vec<BuildHistoryEntry>, max_entries: usize) -> Vec<BuildHistoryEntry> {
    if max_entries == 0 || entries.len() <= max_entries {
        return Vec::new();
    }
    let mut excess = entries.len() - max_entries;
    let mut removed = Vec::new();
    let mut index = entries.len();
    while excess > 0 && index > 0 {
        index -= 1;
        if !entries[index].pinned {
            removed.push(entries.remove(index));
            excess -= 1;
        }
    }
    removed
}

pub fn append_history_entry(
    data_dir: &Path,
    entry: BuildHistoryEntry,
    max_entries: usize,
) -> Result<Vec<BuildHistoryEntry>, String> {
    modify_history(data_dir, |entries| {
        entries.retain(|e| e.id != entry.id);
        entries.insert(0, entry);
        for old in trim_history(entries, max_entries) {
            remove_entry_log(&old);
        }
        entries.clone()
    })
}

pub fn delete_history_entry(data_dir: &Path, id: &str) -> Result<Vec<BuildHistoryEntry>, String> {
    modify_history(data_dir, |entries| {
        if let Some(pos) = entries.iter().position(|e| e.id == id) {
            remove_entry_log(&entries.remove(pos));
        }
        entries.clone()
    })
}

pub fn clear_history(data_dir: &Path) -> Result<(), String> {
    modify_history(data_dir, |entries| {
        for entry in entries.drain(..) {
            remove_entry_log(&entry);
        }
    })
}

pub fn toggle_pin_history_entry(
    data_dir: &Path,
    id: &str,
    pinned: bool,
) -> Result<Vec<BuildHistoryEntry>, String> {
    modify_history(data_dir, |entries| {
        if let Some(entry) = entries.iter_mut().find(|e| e.id == id) {
            entry.pinned = pinned;
        }
        entries.clone()
    })
}

const SCHEDULES_FILE: &str = "build_schedules.json";
const QUEUE_FILE: &str = "build_queue.json";

pub fn load_schedules(data_dir: &Path) -> Result<Vec<BuildSchedule>, String> {
    let path = data_dir.join(SCHEDULES_FILE);
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Erro lendo agendamentos: {e}"))?;
    serde_json::from_str::<Vec<BuildSchedule>>(&raw)
        .map_err(|e| format!("Erro parseando agendamentos: {e}"))
}

pub fn save_schedules(data_dir: &Path, schedules: &[BuildSchedule]) -> Result<(), String> {
    fs::create_dir_all(data_dir).map_err(|e| format!("Erro criando pasta AppData: {e}"))?;
    let json = serde_json::to_string_pretty(schedules)
        .map_err(|e| format!("Erro serializando agendamentos: {e}"))?;
    write_atomic(&data_dir.join(SCHEDULES_FILE), json.as_bytes())
        .map_err(|e| format!("Erro salvando agendamentos: {e}"))
}

pub fn load_queue(data_dir: &Path) -> Result<BuildQueueSnapshot, String> {
    let path = data_dir.join(QUEUE_FILE);
    if !path.exists() {
        return Ok(BuildQueueSnapshot::default());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Erro lendo fila de builds: {e}"))?;
    serde_json::from_str::<BuildQueueSnapshot>(&raw)
        .map_err(|e| format!("Erro parseando fila de builds: {e}"))
}

pub fn save_queue(data_dir: &Path, snapshot: &BuildQueueSnapshot) -> Result<(), String> {
    fs::create_dir_all(data_dir).map_err(|e| format!("Erro criando pasta AppData: {e}"))?;
    let json = serde_json::to_string_pretty(snapshot)
        .map_err(|e| format!("Erro serializando fila de builds: {e}"))?;
    write_atomic(&data_dir.join(QUEUE_FILE), json.as_bytes())
        .map_err(|e| format!("Erro salvando fila de builds: {e}"))
}

const WINDOW_STATE_FILE: &str = "window_state.json";

pub fn load_window_states(data_dir: &Path) -> Result<WindowGeometryMap, String> {
    let path = data_dir.join(WINDOW_STATE_FILE);
    if !path.exists() {
        return Ok(WindowGeometryMap::new());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Erro lendo estado da janela: {e}"))?;
    serde_json::from_str::<WindowGeometryMap>(&raw)
        .map_err(|e| format!("Erro parseando estado da janela: {e}"))
}

pub fn save_window_states(data_dir: &Path, states: &WindowGeometryMap) -> Result<(), String> {
    fs::create_dir_all(data_dir).map_err(|e| format!("Erro criando pasta AppData: {e}"))?;
    let json = serde_json::to_string_pretty(states)
        .map_err(|e| format!("Erro serializando estado da janela: {e}"))?;
    write_atomic(&data_dir.join(WINDOW_STATE_FILE), json.as_bytes())
        .map_err(|e| format!("Erro salvando estado da janela: {e}"))
}

#[cfg(test)]
mod signing_tests {
    use super::*;

    #[test]
    fn revision_one_profiles_keep_the_stage_in_output_names() {
        let mut profile = create_blank_profile("Orbit", "C:\\Builds");
        profile.profile_revision = 1;
        profile.unreal_config.skip_cooking_editor_content = true;
        profile.output_config.folder_name_pattern = "{ProjectName}_{Config}_v{Version}".to_string();
        profile.output_config.zip_name_pattern = "{FolderName}.zip".to_string();
        profile.output_config.organization_pattern = "{Date}-v{Version}".to_string();

        assert!(migrate_profile(&mut profile));
        assert_eq!(profile.profile_revision, CURRENT_PROFILE_REVISION);
        assert!(profile.unreal_config.skip_cooking_editor_content);
        assert_eq!(
            profile.output_config.folder_name_pattern,
            "{ProjectName}_{Config}_v{Version}-{Stage}"
        );
        assert_eq!(profile.output_config.zip_name_pattern, "{FolderName}.zip");
        assert_eq!(profile.output_config.organization_pattern, "{Date}-v{Version}-{Stage}");
        assert!(!migrate_profile(&mut profile));
    }

    #[test]
    fn signed_export_embeds_author_when_enabled() {
        let profile = create_blank_profile("Orbit", "C:\\Builds");
        let mut cfg = default_global_settings();
        cfg.author_display_name = "  Spike ".to_string();
        cfg.author_role = "Tech Artist".to_string();
        cfg.sign_exported_profiles = true;

        let env = build_export_envelope_signed(&profile, Some(&cfg));
        assert_eq!(env.exported_by.as_deref(), Some("Spike"));
        assert_eq!(env.exported_by_role.as_deref(), Some("Tech Artist"));
        assert_eq!(env.profile.signed_by.as_deref(), Some("Spike"));
        assert!(env.profile.signed_at.is_some());
    }

    #[test]
    fn export_is_anonymous_when_signing_disabled_or_name_empty() {
        let profile = create_blank_profile("Orbit", "C:\\Builds");
        let mut cfg = default_global_settings();
        cfg.author_display_name = "Spike".to_string();
        cfg.sign_exported_profiles = false;
        let env = build_export_envelope_signed(&profile, Some(&cfg));
        assert!(env.exported_by.is_none());

        cfg.sign_exported_profiles = true;
        cfg.author_display_name = "   ".to_string();
        let env2 = build_export_envelope_signed(&profile, Some(&cfg));
        assert!(env2.exported_by.is_none());
        assert!(build_export_envelope_signed(&profile, None).exported_by.is_none());
    }

    #[test]
    fn import_keeps_signature_from_envelope() {
        let profile = create_blank_profile("Orbit", "C:\\Builds");
        let mut cfg = default_global_settings();
        cfg.author_display_name = "Spike".to_string();
        cfg.sign_exported_profiles = true;
        let env = build_export_envelope_signed(&profile, Some(&cfg));
        let raw = serde_json::to_string(&env).unwrap();
        let imported = parse_imported_profile(&raw).expect("import");
        assert_eq!(imported.signed_by.as_deref(), Some("Spike"));
        assert!(imported.name.ends_with("(Importado)"));
    }
}

#[cfg(test)]
mod history_tests {
    use super::*;
    use crate::models::BuildStatus;

    fn entry(id: &str, started_at: &str, pinned: bool) -> BuildHistoryEntry {
        BuildHistoryEntry {
            id: id.to_string(),
            profile_id: "p".to_string(),
            profile_name: "P".to_string(),
            project_name: "Game".to_string(),
            started_at: started_at.to_string(),
            finished_at: started_at.to_string(),
            duration_secs: 1.0,
            author: String::new(),
            git_branch: String::new(),
            git_commit: String::new(),
            git_commit_subject: String::new(),
            version: "1.0.0".to_string(),
            build_number: 1,
            engine_version: String::new(),
            platform: "Win64".to_string(),
            configuration: "Shipping".to_string(),
            output_path: String::new(),
            zip_path: None,
            output_size_bytes: 0,
            steam_uploaded: false,
            steam_app_id: None,
            steam_build_id: None,
            steam_branch: None,
            steam_preview: false,
            stages_executed: Vec::new(),
            status: BuildStatus::Success,
            error_message: None,
            log_file_path: String::new(),
            pinned,
            maps_used: Vec::new(),
            trigger: crate::models::BuildTrigger::default(),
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

    #[test]
    fn trim_history_keeps_pinned_entries() {
        let mut entries = vec![
            entry("new", "2026-01-03", false),
            entry("mid", "2026-01-02", false),
            entry("old-pinned", "2026-01-01", true),
        ];
        let removed = trim_history(&mut entries, 2);
        assert_eq!(removed.len(), 1);
        assert_eq!(removed[0].id, "mid");
        assert!(entries.iter().any(|e| e.id == "old-pinned"));
    }

    #[test]
    fn corrupt_history_is_quarantined_instead_of_failing() {
        let dir = std::env::temp_dir().join(format!("ubs_hist_{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("build_history.json"), b"{ not json").unwrap();
        let loaded = load_history(&dir).unwrap();
        assert!(loaded.is_empty());
        append_history_entry(&dir, entry("a", "2026-01-01", false), 10).unwrap();
        assert_eq!(load_history(&dir).unwrap().len(), 1);
        let _ = fs::remove_dir_all(&dir);
    }
}
