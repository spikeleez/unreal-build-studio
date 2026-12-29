use crate::discovery;
use crate::git_ops;
use crate::models::{
    BuildProfile, ExportedProfileEnvelope, GitProfileConfig, OutputConfig, ProjectRepoConfig,
    ProjectRepoConfigStatus, ProjectRepoPreset, SteamConfig, UnrealBuildConfig,
};
use crate::{output_mgr, storage};
use chrono::Utc;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

const REPO_CONFIG_SCHEMA_VERSION: u32 = 2;
pub const CANONICAL_REPO_CONFIG_FILE: &str = "unreal-build.config.json";
const FALLBACK_REPO_CONFIG_FILES: &[&str] = &[
    "unreal-build.config.json",
    ".ubs-build.json",
];

pub fn locate_repo_config_path(uproject_path: &str) -> Option<PathBuf> {
    let trimmed = uproject_path.trim();
    if trimmed.is_empty() {
        return None;
    }
    let upath = Path::new(trimmed);
    let project_dir = upath.parent()?;

    for name in FALLBACK_REPO_CONFIG_FILES {
        let cand = project_dir.join(name);
        if cand.is_file() {
            return Some(cand);
        }
    }

    if let Some(git_root) = git_ops::get_git_repo_root(project_dir) {
        if git_root != project_dir {
            for name in FALLBACK_REPO_CONFIG_FILES {
                let cand = git_root.join(name);
                if cand.is_file() {
                    return Some(cand);
                }
            }
        }
    }

    None
}

pub fn canonical_write_path(uproject_path: &str) -> Result<PathBuf, String> {
    let upath = Path::new(uproject_path.trim());
    let project_dir = upath
        .parent()
        .ok_or_else(|| "Projeto .uproject inválido para salvar configuração.".to_string())?;
    if !project_dir.exists() {
        return Err(format!("Diretório do projeto não encontrado: {}", project_dir.display()));
    }
    if let Some(existing) = locate_repo_config_path(uproject_path) {
        return Ok(existing);
    }
    Ok(project_dir.join(CANONICAL_REPO_CONFIG_FILE))
}

fn sanitize_git_for_repo(mut cfg: GitProfileConfig) -> GitProfileConfig {
    cfg.worktree_path.clear();
    cfg.keep_build_copy = false;
    cfg
}

fn sanitize_unreal_for_repo(mut cfg: UnrealBuildConfig) -> UnrealBuildConfig {
    cfg.sign_pak_key_file.clear();
    cfg.package_encryption_key_file.clear();
    cfg
}

fn sanitize_output_for_repo(mut cfg: OutputConfig) -> OutputConfig {
    cfg.output_root_dir.clear();
    cfg.zip_output_dir.clear();
    cfg.cloud_target.account_id.clear();
    cfg
}

fn sanitize_steam_for_repo(mut cfg: SteamConfig) -> SteamConfig {
    cfg.steam_sdk_path_override.clear();
    cfg.content_root.clear();
    cfg.build_output_path.clear();
    cfg.local_content_server_path.clear();
    for depot in &mut cfg.depots {
        depot.content_root_override.clear();
    }
    cfg
}

fn migrate_repo_config(cfg: &mut ProjectRepoConfig) {
    if cfg.schema_version < 2 {
        output_mgr::split_stage_from_version_tokens(&mut cfg.output_config);
        cfg.schema_version = REPO_CONFIG_SCHEMA_VERSION;
    }
}

fn parse_repo_config_file(path: &Path) -> Result<ProjectRepoConfig, String> {
    let raw = fs::read_to_string(path)
        .map_err(|e| format!("Falha ao ler {}: {e}", path.display()))?;

    if let Ok(mut cfg) = serde_json::from_str::<ProjectRepoConfig>(&raw) {
        migrate_repo_config(&mut cfg);
        return Ok(cfg);
    }

    if let Ok(env) = serde_json::from_str::<ExportedProfileEnvelope>(&raw) {
        let mut p = env.profile;
        storage::migrate_profile(&mut p);
        return Ok(repo_config_from_profile(&p, &p.name, "", HashMap::new()));
    }

    if let Ok(mut p) = serde_json::from_str::<BuildProfile>(&raw) {
        storage::migrate_profile(&mut p);
        return Ok(repo_config_from_profile(&p, &p.name, "", HashMap::new()));
    }

    Err(format!(
        "Formato JSON inválido em {}.",
        path.file_name().and_then(|s| s.to_str()).unwrap_or(CANONICAL_REPO_CONFIG_FILE)
    ))
}

fn repo_config_from_profile(
    profile: &BuildProfile,
    project_name: &str,
    engine_assoc: &str,
    presets: HashMap<String, ProjectRepoPreset>,
) -> ProjectRepoConfig {
    ProjectRepoConfig {
        schema_version: REPO_CONFIG_SCHEMA_VERSION,
        project_name: project_name.to_string(),
        engine_association: engine_assoc.to_string(),
        updated_at: Utc::now().to_rfc3339(),
        presets,
        git_config: sanitize_git_for_repo(profile.git_config.clone()),
        version_config: profile.version_config.clone(),
        unreal_config: sanitize_unreal_for_repo(profile.unreal_config.clone()),
        output_config: sanitize_output_for_repo(profile.output_config.clone()),
        steam_config: sanitize_steam_for_repo(profile.steam_config.clone()),
        automation: profile.automation.clone(),
        notification_config: profile.notification_config.clone(),
        sequences: Some(profile.run_config.sequences.clone()),
    }
}

fn expected_profile_snapshot_for_compare(
    profile: &BuildProfile,
    repo_cfg: &ProjectRepoConfig,
) -> serde_json::Value {
    let active_cfg_key = profile.unreal_config.configuration.as_str();
    let mut unreal = sanitize_unreal_for_repo(repo_cfg.unreal_config.clone());
    let mut steam = sanitize_steam_for_repo(repo_cfg.steam_config.clone());
    if let Some(preset) = repo_cfg.presets.get(active_cfg_key) {
        if let Some(ref u) = preset.unreal_config {
            unreal = sanitize_unreal_for_repo(u.clone());
        }
        if let Some(ref branch) = preset.steam_set_live_branch {
            steam.set_live_branch = branch.clone();
        }
        if let Some(preview) = preset.steam_preview_only {
            steam.preview_only = preview;
        }
    }

    serde_json::json!({
        "gitConfig": sanitize_git_for_repo(repo_cfg.git_config.clone()),
        "versionConfig": &repo_cfg.version_config,
        "unrealConfig": unreal,
        "outputConfig": sanitize_output_for_repo(repo_cfg.output_config.clone()),
        "steamConfig": steam,
        "automation": &repo_cfg.automation,
        "notificationConfig": &repo_cfg.notification_config,
        "sequences": repo_cfg.sequences.as_ref().unwrap_or(&profile.run_config.sequences),
    })
}

fn local_profile_snapshot_for_compare(profile: &BuildProfile) -> serde_json::Value {
    serde_json::json!({
        "gitConfig": sanitize_git_for_repo(profile.git_config.clone()),
        "versionConfig": &profile.version_config,
        "unrealConfig": sanitize_unreal_for_repo(profile.unreal_config.clone()),
        "outputConfig": sanitize_output_for_repo(profile.output_config.clone()),
        "steamConfig": sanitize_steam_for_repo(profile.steam_config.clone()),
        "automation": &profile.automation,
        "notificationConfig": &profile.notification_config,
        "sequences": &profile.run_config.sequences,
    })
}

pub fn has_local_overrides(profile: &BuildProfile, repo_cfg: &ProjectRepoConfig) -> bool {
    let local = local_profile_snapshot_for_compare(profile);
    let expected = expected_profile_snapshot_for_compare(profile, repo_cfg);
    local != expected
}

pub fn apply_repo_config_to_profile(
    profile: &mut BuildProfile,
    repo_cfg: &ProjectRepoConfig,
    preset_name: Option<&str>,
) {
    let keep_worktree = profile.git_config.worktree_path.clone();
    let keep_output_root = profile.output_config.output_root_dir.clone();
    let keep_zip_dir = profile.output_config.zip_output_dir.clone();
    let keep_cloud_account = profile.output_config.cloud_target.account_id.clone();
    let keep_steam_sdk = profile.steam_config.steam_sdk_path_override.clone();
    let keep_content_root = profile.steam_config.content_root.clone();
    let keep_build_out = profile.steam_config.build_output_path.clone();
    let keep_local_cs = profile.steam_config.local_content_server_path.clone();
    let keep_sign_pak = profile.unreal_config.sign_pak_key_file.clone();
    let keep_enc_pak = profile.unreal_config.package_encryption_key_file.clone();

    let mut next_git = repo_cfg.git_config.clone();
    if !keep_worktree.trim().is_empty() {
        next_git.worktree_path = keep_worktree;
    }
    next_git.keep_build_copy = profile.git_config.keep_build_copy;

    let mut next_unreal = repo_cfg.unreal_config.clone();
    next_unreal.sign_pak_key_file = keep_sign_pak;
    next_unreal.package_encryption_key_file = keep_enc_pak;

    let mut next_output = repo_cfg.output_config.clone();
    if !keep_output_root.trim().is_empty() {
        next_output.output_root_dir = keep_output_root;
    }
    if !keep_zip_dir.trim().is_empty() {
        next_output.zip_output_dir = keep_zip_dir;
    }
    if !keep_cloud_account.trim().is_empty() {
        next_output.cloud_target.account_id = keep_cloud_account;
    }

    let mut next_steam = repo_cfg.steam_config.clone();
    if !keep_steam_sdk.trim().is_empty() {
        next_steam.steam_sdk_path_override = keep_steam_sdk;
    }
    if !keep_content_root.trim().is_empty() {
        next_steam.content_root = keep_content_root;
    }
    if !keep_build_out.trim().is_empty() {
        next_steam.build_output_path = keep_build_out;
    }
    if !keep_local_cs.trim().is_empty() {
        next_steam.local_content_server_path = keep_local_cs;
    }

    if let Some(key) = preset_name {
        if let Some(preset) = repo_cfg.presets.get(key) {
            if let Some(ref u) = preset.unreal_config {
                let mut applied = u.clone();
                applied.sign_pak_key_file = next_unreal.sign_pak_key_file;
                applied.package_encryption_key_file = next_unreal.package_encryption_key_file;
                next_unreal = applied;
            }
            if let Some(ref br) = preset.steam_set_live_branch {
                next_steam.set_live_branch = br.clone();
            }
            if let Some(prev) = preset.steam_preview_only {
                next_steam.preview_only = prev;
            }
        }
    }

    let existing_snapshot = profile.clone();
    profile.git_config = next_git;
    profile.version_config = repo_cfg.version_config.clone();
    profile.unreal_config = next_unreal;
    profile.output_config = next_output;
    profile.steam_config = next_steam;
    profile.automation = repo_cfg.automation.clone();
    profile.notification_config = repo_cfg.notification_config.clone();
    if let Some(sequences) = &repo_cfg.sequences {
        profile.run_config.sequences = sequences.clone();
    }
    crate::versioning::reconcile_imported_versioning(Some(&existing_snapshot), profile, &[]);
}

pub fn inspect_repo_config_status(profile: &BuildProfile) -> ProjectRepoConfigStatus {
    let Some(path) = locate_repo_config_path(&profile.uproject_path) else {
        return ProjectRepoConfigStatus {
            found: false,
            config_path: None,
            file_name: CANONICAL_REPO_CONFIG_FILE.to_string(),
            has_local_overrides: false,
            config: None,
            available_presets: Vec::new(),
            error: None,
        };
    };

    let file_name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(CANONICAL_REPO_CONFIG_FILE)
        .to_string();

    match parse_repo_config_file(&path) {
        Ok(cfg) => {
            let mut preset_keys: Vec<String> = cfg.presets.keys().cloned().collect();
            preset_keys.sort();
            let modified = has_local_overrides(profile, &cfg);
            ProjectRepoConfigStatus {
                found: true,
                config_path: Some(path.to_string_lossy().to_string()),
                file_name,
                has_local_overrides: modified,
                config: Some(cfg),
                available_presets: preset_keys,
                error: None,
            }
        }
        Err(err) => ProjectRepoConfigStatus {
            found: true,
            config_path: Some(path.to_string_lossy().to_string()),
            file_name,
            has_local_overrides: false,
            config: None,
            available_presets: Vec::new(),
            error: Some(err),
        },
    }
}

pub fn save_profile_to_repo_config(
    profile: &BuildProfile,
    save_preset_for_config: bool,
) -> Result<ProjectRepoConfigStatus, String> {
    let write_path = canonical_write_path(&profile.uproject_path)?;
    let mut existing_presets = if write_path.is_file() {
        parse_repo_config_file(&write_path)
            .map(|c| c.presets)
            .unwrap_or_default()
    } else {
        HashMap::new()
    };

    if save_preset_for_config {
        let cfg_key = profile.unreal_config.configuration.as_str().to_string();
        existing_presets.insert(
            cfg_key,
            ProjectRepoPreset {
                unreal_config: Some(sanitize_unreal_for_repo(profile.unreal_config.clone())),
                steam_set_live_branch: Some(profile.steam_config.set_live_branch.clone()),
                steam_preview_only: Some(profile.steam_config.preview_only),
            },
        );
    }

    let (proj_name, engine_assoc) =
        match discovery::inspect_hub_project_quick(&profile.uproject_path) {
            Ok(info) => (info.display_name, info.engine_association),
            Err(_) => (profile.name.clone(), profile.engine_id_override.clone().unwrap_or_default()),
        };

    let repo_cfg = repo_config_from_profile(profile, &proj_name, &engine_assoc, existing_presets);
    let json = serde_json::to_string_pretty(&repo_cfg)
        .map_err(|e| format!("Erro serializando config do repositório: {e}"))?;
    storage::write_atomic(&write_path, json.as_bytes())
        .map_err(|e| format!("Erro gravando config no repositório: {e}"))?;

    Ok(inspect_repo_config_status(profile))
}

pub fn reset_profile_to_repo(
    data_dir: &Path,
    mut profile: BuildProfile,
    preset_name: Option<String>,
) -> Result<BuildProfile, String> {
    let path = locate_repo_config_path(&profile.uproject_path).ok_or_else(|| {
        format!(
            "Nenhum arquivo '{}' encontrado neste projeto.",
            CANONICAL_REPO_CONFIG_FILE
        )
    })?;
    let cfg = parse_repo_config_file(&path)?;
    let target_preset = preset_name.as_deref();
    apply_repo_config_to_profile(&mut profile, &cfg, target_preset);
    storage::save_profile(data_dir, profile)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn repo_config_strips_secrets_merges_presets_and_detects_local_map_override() {
        let dir = std::env::temp_dir().join(format!("ubs_repo_cfg_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let uproj = dir.join("Arena.uproject");
        fs::write(&uproj, r#"{"FileVersion": 3, "EngineAssociation": "5.8"}"#).unwrap();

        let mut profile = storage::create_blank_profile("Arena", "C:\\Builds");
        profile.uproject_path = uproj.to_string_lossy().to_string();
        profile.output_config.output_root_dir = "D:\\MyLocalBuilds".to_string();
        profile.steam_config.steam_sdk_path_override = "E:\\LocalSDK".to_string();
        profile.steam_config.app_id = "2941200".to_string();
        profile.steam_config.set_live_branch = "qa-internal".to_string();
        profile.unreal_config.selected_maps = vec!["/Game/Maps/Lobby".to_string()];

        let status = save_profile_to_repo_config(&profile, true).unwrap();
        assert!(status.found);
        assert!(!status.has_local_overrides);
        let saved_cfg = status.config.unwrap();
        assert!(saved_cfg.output_config.output_root_dir.is_empty());
        assert!(saved_cfg.steam_config.steam_sdk_path_override.is_empty());
        assert_eq!(saved_cfg.steam_config.app_id, "2941200");
        assert!(saved_cfg.presets.contains_key("Shipping"));

        // Local user changes maps -> has_local_overrides becomes true
        let mut modified = profile.clone();
        modified.unreal_config.selected_maps.push("/Game/Maps/TestMap".to_string());
        let mod_status = inspect_repo_config_status(&modified);
        assert!(mod_status.has_local_overrides);

        // Reset restores repo maps while preserving local paths
        let data_dir = dir.join("AppData");
        let reset = reset_profile_to_repo(&data_dir, modified, Some("Shipping".to_string())).unwrap();
        assert_eq!(reset.unreal_config.selected_maps, vec!["/Game/Maps/Lobby"]);
        assert_eq!(reset.output_config.output_root_dir, "D:\\MyLocalBuilds");
        assert_eq!(reset.steam_config.steam_sdk_path_override, "E:\\LocalSDK");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn old_repo_config_keeps_the_stage_in_version_tokens() {
        let profile = storage::create_blank_profile("Arena", "C:\\Builds");
        let mut cfg = repo_config_from_profile(&profile, "Arena", "5.8", HashMap::new());
        cfg.schema_version = 1;
        cfg.output_config.folder_name_pattern = "{ProjectName}_v{Version}".to_string();
        migrate_repo_config(&mut cfg);
        assert_eq!(cfg.schema_version, REPO_CONFIG_SCHEMA_VERSION);
        assert_eq!(cfg.output_config.folder_name_pattern, "{ProjectName}_v{Version}-{Stage}");

        cfg.output_config.folder_name_pattern = "{ProjectName}_v{Version}".to_string();
        migrate_repo_config(&mut cfg);
        assert_eq!(cfg.output_config.folder_name_pattern, "{ProjectName}_v{Version}");
    }

    #[test]
    fn repo_config_persists_output_structure_zip_cleanup_and_cloud_folder_without_account_id() {
        let dir = std::env::temp_dir().join(format!("ubs_repo_out_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let uproj = dir.join("EggSmash.uproject");
        fs::write(&uproj, r#"{"FileVersion": 3, "EngineAssociation": "5.9"}"#).unwrap();

        let mut profile = storage::create_blank_profile("Egg Smash", "F:\\MyLocalBuilds");
        profile.uproject_path = uproj.to_string_lossy().to_string();
        profile.output_config.organize_builds = true;
        profile.output_config.organization_pattern = "{Date}-{Platform}-v{Version}".to_string();
        profile.output_config.create_zip = true;
        profile.output_config.delete_folder_after_zip = true;
        profile.output_config.zip_name_pattern = "{ProjectName}_v{Version}.zip".to_string();
        profile.output_config.cloud_target.mode = crate::models::OutputDestinationMode::GoogleDrive;
        profile.output_config.cloud_target.account_id = "pc-a-account-uuid".to_string();
        profile.output_config.cloud_target.drive_id = "0AFShared".to_string();
        profile.output_config.cloud_target.drive_name = "Studio Builds".to_string();
        profile.output_config.cloud_target.is_shared_drive = true;
        profile.output_config.cloud_target.folder_id = "folder-123".to_string();
        profile.output_config.cloud_target.folder_path_label = "Studio Builds / Egg Smash".to_string();
        profile.output_config.cloud_target.delete_local_after_upload = true;

        let status = save_profile_to_repo_config(&profile, false).unwrap();
        let saved = status.config.expect("saved config");
        assert!(saved.output_config.output_root_dir.is_empty());
        assert!(saved.output_config.cloud_target.account_id.is_empty());
        assert!(saved.output_config.organize_builds);
        assert_eq!(saved.output_config.organization_pattern, "{Date}-{Platform}-v{Version}");
        assert!(saved.output_config.delete_folder_after_zip);
        assert_eq!(saved.output_config.cloud_target.mode, crate::models::OutputDestinationMode::GoogleDrive);
        assert_eq!(saved.output_config.cloud_target.folder_id, "folder-123");
        assert_eq!(saved.output_config.cloud_target.folder_path_label, "Studio Builds / Egg Smash");

        // Teammate B has a different local Google account UUID -> no false local override!
        let mut teammate_b = profile.clone();
        teammate_b.output_config.cloud_target.account_id = "pc-b-account-uuid".to_string();
        assert!(!inspect_repo_config_status(&teammate_b).has_local_overrides);

        // Applying repo config preserves Teammate B's local account_id
        apply_repo_config_to_profile(&mut teammate_b, &saved, None);
        assert_eq!(teammate_b.output_config.cloud_target.account_id, "pc-b-account-uuid");
        assert_eq!(teammate_b.output_config.cloud_target.folder_id, "folder-123");
        assert!(teammate_b.output_config.delete_folder_after_zip);

        let _ = fs::remove_dir_all(&dir);
    }
}
