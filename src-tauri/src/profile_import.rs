use crate::cloud_storage;
use crate::discovery;
use crate::models::{
    BuildHistoryEntry, BuildProfile, CloudProviderKind, DiscoveredUnrealProject,
    EngineInstallation, ExportedProfileEnvelope, GlobalSettings, ImportItemStatus,
    ImportWebhookPrompt, OutputDestinationMode, ProfileImportPreview, ProfileImportReviewItem,
    SteamConfig,
};
use crate::{storage, vault, versioning};
use std::path::Path;

struct ParsedEnvelope {
    profile: BuildProfile,
    source_name: String,
    exported_by: Option<String>,
    exported_by_role: Option<String>,
    exported_at: Option<String>,
}

fn parse_import_envelope(raw_json: &str) -> Result<ParsedEnvelope, String> {
    if let Ok(env) = serde_json::from_str::<ExportedProfileEnvelope>(raw_json) {
        let mut profile = env.profile;
        if profile.signed_by.is_none() && env.exported_by.is_some() {
            profile.signed_by = env.exported_by.clone();
            profile.signed_at = Some(env.exported_at.clone());
        }
        let clean_name = clean_imported_name(&profile.name);
        return Ok(ParsedEnvelope {
            profile,
            source_name: clean_name,
            exported_by: env.exported_by,
            exported_by_role: env.exported_by_role,
            exported_at: Some(env.exported_at),
        });
    }

    let profile = serde_json::from_str::<BuildProfile>(raw_json)
        .map_err(|e| format!("Arquivo de configuração inválido: {e}"))?;
    let clean_name = clean_imported_name(&profile.name);
    Ok(ParsedEnvelope {
        profile,
        source_name: clean_name,
        exported_by: None,
        exported_by_role: None,
        exported_at: None,
    })
}

fn clean_imported_name(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(stripped) = trimmed.strip_suffix("(Importado)") {
        let clean = stripped.trim();
        if !clean.is_empty() {
            return clean.to_string();
        }
    }
    if trimmed.is_empty() {
        "Projeto importado".to_string()
    } else {
        trimmed.to_string()
    }
}

fn extract_uproject_filename(path: &str) -> Option<String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return None;
    }
    Path::new(trimmed)
        .file_name()
        .and_then(|s| s.to_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty())
}

fn find_matching_existing_profile<'a>(
    existing_profiles: &'a [BuildProfile],
    imported: &BuildProfile,
    source_name: &str,
    source_uproject_file: Option<&str>,
) -> Option<&'a BuildProfile> {
    if let Some(target_file) = source_uproject_file {
        if let Some(hit) = existing_profiles.iter().find(|p| {
            extract_uproject_filename(&p.uproject_path)
                .map(|f| f.eq_ignore_ascii_case(target_file))
                .unwrap_or(false)
        }) {
            return Some(hit);
        }
    }

    let app_id = imported.steam_config.app_id.trim();
    if !app_id.is_empty() {
        if let Some(hit) = existing_profiles
            .iter()
            .find(|p| p.steam_config.app_id.trim().eq_ignore_ascii_case(app_id))
        {
            return Some(hit);
        }
    }

    existing_profiles
        .iter()
        .find(|p| clean_imported_name(&p.name).eq_ignore_ascii_case(source_name))
}

fn match_local_engine<'a>(
    engines: &'a [EngineInstallation],
    uproject_path: &str,
    preferred_id: Option<&str>,
) -> Option<&'a EngineInstallation> {
    if let Some(id) = preferred_id {
        if let Some(found) = engines.iter().find(|e| e.id == id) {
            return Some(found);
        }
    }
    if !uproject_path.trim().is_empty() {
        if let Ok(insp) = discovery::inspect_uproject(uproject_path) {
            let assoc = insp.engine_association.trim();
            if !assoc.is_empty() {
                if let Some(found) = engines.iter().find(|e| {
                    e.version.eq_ignore_ascii_case(assoc)
                        || e.version.starts_with(assoc)
                        || e.name.eq_ignore_ascii_case(assoc)
                }) {
                    return Some(found);
                }
            }
        }
    }
    engines.first()
}

/// Steam content paths are machine-specific: an update keeps the local ones.
fn keep_local_steam_paths(resolved: &mut SteamConfig, existing: &SteamConfig) {
    resolved.content_root = existing.content_root.clone();
    resolved.build_output_path = existing.build_output_path.clone();
    resolved.local_content_server_path = existing.local_content_server_path.clone();
    for depot in &mut resolved.depots {
        depot.content_root_override = existing
            .depots
            .iter()
            .find(|d| d.depot_id == depot.depot_id)
            .map(|d| d.content_root_override.clone())
            .unwrap_or_default();
    }
}

/// A teammate's absolute Steam paths only survive when they also exist on this machine.
fn drop_missing_steam_paths(steam: &mut SteamConfig) {
    let keep_if_exists = |value: &mut String| {
        if !value.trim().is_empty() && !Path::new(value.trim()).exists() {
            value.clear();
        }
    };
    keep_if_exists(&mut steam.content_root);
    keep_if_exists(&mut steam.build_output_path);
    keep_if_exists(&mut steam.local_content_server_path);
    for depot in &mut steam.depots {
        keep_if_exists(&mut depot.content_root_override);
    }
}

pub(crate) struct LocalEnvironmentSnapshot {
    pub existing_profiles: Vec<BuildProfile>,
    pub settings: GlobalSettings,
    pub history: Vec<BuildHistoryEntry>,
    pub engines: Vec<EngineInstallation>,
    pub discovered_projects: Vec<DiscoveredUnrealProject>,
    pub has_github_pat: bool,
    pub existing_steam_configured: bool,
    pub configured_webhooks: std::collections::HashMap<String, Option<String>>,
}

/// Inspects an exported profile JSON against this machine's Hub profiles, engines,
/// discovered projects, cloud accounts, and DPAPI vault without writing anything to disk.
pub fn preview_import(data_dir: &Path, raw_json: &str) -> Result<ProfileImportPreview, String> {
    let parsed = parse_import_envelope(raw_json)?;
    let existing_profiles = storage::list_profiles(data_dir).unwrap_or_default();
    let settings = storage::load_settings(data_dir).unwrap_or_else(|_| storage::default_global_settings());
    let history = storage::load_history(data_dir).unwrap_or_default();
    let engines = discovery::discover_unreal_engines(&settings.custom_engines);
    let source_uproject_file = extract_uproject_filename(&parsed.profile.uproject_path);

    let matched = find_matching_existing_profile(
        &existing_profiles,
        &parsed.profile,
        &parsed.source_name,
        source_uproject_file.as_deref(),
    );

    let discovered_projects = if matched
        .map(|p| !p.uproject_path.trim().is_empty())
        .unwrap_or(false)
    {
        Vec::new()
    } else {
        discovery::discover_unreal_projects(&engines, &[])
    };

    let global_secrets = vault::get_global_secrets_status(data_dir).ok();
    let has_github_pat = global_secrets.map(|s| s.has_github_pat).unwrap_or(false);

    let mut existing_steam_configured = false;
    let mut configured_webhooks = std::collections::HashMap::new();
    if let Some(m) = matched {
        if let Ok(st) = vault::get_profile_secrets_status(data_dir, &m.id) {
            existing_steam_configured = st.has_steam_username && st.has_steam_password;
        }
        let target_ids: Vec<String> = parsed
            .profile
            .notification_config
            .targets
            .iter()
            .map(|t| t.id.clone())
            .collect();
        if let Ok(whs) = vault::get_webhook_secrets_status(data_dir, &m.id, &target_ids) {
            for w in whs {
                if w.has_url {
                    configured_webhooks.insert(w.target_id, Some(w.masked_url));
                }
            }
        }
    }

    let snapshot = LocalEnvironmentSnapshot {
        existing_profiles,
        settings,
        history,
        engines,
        discovered_projects,
        has_github_pat,
        existing_steam_configured,
        configured_webhooks,
    };

    Ok(build_import_preview(parsed, snapshot))
}

fn build_import_preview(
    parsed: ParsedEnvelope,
    env: LocalEnvironmentSnapshot,
) -> ProfileImportPreview {
    let source_uproject_file = extract_uproject_filename(&parsed.profile.uproject_path);
    let matched = find_matching_existing_profile(
        &env.existing_profiles,
        &parsed.profile,
        &parsed.source_name,
        source_uproject_file.as_deref(),
    );

    let mut resolved = parsed.profile.clone();
    resolved.name = matched
        .map(|m| m.name.clone())
        .unwrap_or_else(|| parsed.source_name.clone());

    let mut items: Vec<ProfileImportReviewItem> = Vec::new();

    // 1. Project (.uproject) resolution
    let (uproject_resolution, needs_uproject_path) = if let Some(existing) = matched {
        if !existing.uproject_path.trim().is_empty() {
            resolved.uproject_path = existing.uproject_path.clone();
            items.push(ProfileImportReviewItem {
                id: "project.uproject".to_string(),
                category: "project".to_string(),
                status: ImportItemStatus::AutoFilled,
                title_pt: "Projeto .uproject mantido do seu Hub".to_string(),
                title_en: ".uproject path preserved from your Hub".to_string(),
                detail_pt: format!("Vinculado automaticamente ao projeto existente \"{}\".", existing.name),
                detail_en: format!("Automatically linked to your existing Hub project \"{}\".", existing.name),
                value_preview: Some(existing.uproject_path.clone()),
            });
            ("existing_profile".to_string(), false)
        } else {
            resolved.uproject_path.clear();
            ("missing".to_string(), true)
        }
    } else if !resolved.uproject_path.trim().is_empty()
        && Path::new(resolved.uproject_path.trim()).is_file()
    {
        let p = resolved.uproject_path.clone();
        items.push(ProfileImportReviewItem {
            id: "project.uproject".to_string(),
            category: "project".to_string(),
            status: ImportItemStatus::AutoFilled,
            title_pt: "Projeto .uproject encontrado no mesmo caminho".to_string(),
            title_en: ".uproject found at the same path".to_string(),
            detail_pt: "O arquivo .uproject existe neste PC e já foi validado.".to_string(),
            detail_en: "The .uproject file exists on this PC and was validated.".to_string(),
            value_preview: Some(p),
        });
        ("same_path".to_string(), false)
    } else if let Some(target_file) = source_uproject_file.as_deref() {
        if let Some(found) = env.discovered_projects.iter().find(|dp| {
            extract_uproject_filename(&dp.uproject_path)
                .map(|f| f.eq_ignore_ascii_case(target_file))
                .unwrap_or(false)
        }) {
            resolved.uproject_path = found.uproject_path.clone();
            items.push(ProfileImportReviewItem {
                id: "project.uproject".to_string(),
                category: "project".to_string(),
                status: ImportItemStatus::AutoFilled,
                title_pt: "Projeto .uproject localizado automaticamente no seu PC".to_string(),
                title_en: ".uproject auto-located on your PC".to_string(),
                detail_pt: format!(
                    "Encontramos \"{}\" automaticamente sem você precisar configurar o caminho.",
                    target_file
                ),
                detail_en: format!(
                    "Found \"{}\" automatically so you do not need to configure the path.",
                    target_file
                ),
                value_preview: Some(found.uproject_path.clone()),
            });
            ("auto_discovered".to_string(), false)
        } else {
            resolved.uproject_path.clear();
            items.push(ProfileImportReviewItem {
                id: "project.uproject".to_string(),
                category: "project".to_string(),
                status: ImportItemStatus::NeedsInput,
                title_pt: "Localizar arquivo .uproject neste PC".to_string(),
                title_en: "Locate .uproject file on this PC".to_string(),
                detail_pt: format!(
                    "Não encontramos \"{}\" automaticamente — selecione onde o projeto está clonado no seu PC.",
                    target_file
                ),
                detail_en: format!(
                    "Could not auto-locate \"{}\" — pick where the project is cloned on your PC.",
                    target_file
                ),
                value_preview: None,
            });
            ("missing".to_string(), true)
        }
    } else {
        resolved.uproject_path.clear();
        items.push(ProfileImportReviewItem {
            id: "project.uproject".to_string(),
            category: "project".to_string(),
            status: ImportItemStatus::NeedsInput,
            title_pt: "Selecionar arquivo .uproject".to_string(),
            title_en: "Select .uproject file".to_string(),
            detail_pt: "A configuração exportada não informava um caminho de projeto.".to_string(),
            detail_en: "The exported profile did not specify a project path.".to_string(),
            value_preview: None,
        });
        ("missing".to_string(), true)
    };

    // 2. Engine resolution (strip foreign engine IDs, preserve local override if matched)
    let local_engine_override = matched.and_then(|m| m.engine_id_override.clone());
    resolved.engine_id_override = local_engine_override.clone();
    let matched_engine = match_local_engine(
        &env.engines,
        &resolved.uproject_path,
        local_engine_override.as_deref(),
    );
    let matched_engine_label = matched_engine.map(|e| format!("{} ({})", e.name, e.version));
    if let Some(ref eng_label) = matched_engine_label {
        items.push(ProfileImportReviewItem {
            id: "project.engine".to_string(),
            category: "build".to_string(),
            status: ImportItemStatus::AutoFilled,
            title_pt: "Unreal Engine associada automaticamente".to_string(),
            title_en: "Unreal Engine matched automatically".to_string(),
            detail_pt: "Instalação local compatível pronta para compilar e empacotar.".to_string(),
            detail_en: "Compatible local engine installation ready to build and package.".to_string(),
            value_preview: Some(eng_label.clone()),
        });
    }

    // 3. Build & Unreal configuration
    items.push(ProfileImportReviewItem {
        id: "build.unreal".to_string(),
        category: "build".to_string(),
        status: ImportItemStatus::AutoFilled,
        title_pt: "Preset Unreal, mapas e flags UAT".to_string(),
        title_en: "Unreal preset, maps & UAT flags".to_string(),
        detail_pt: format!(
            "Plataforma {}, configuração {} e flags de empacotamento já aplicadas.",
            resolved.unreal_config.platform,
            resolved.unreal_config.configuration.as_str()
        ),
        detail_en: format!(
            "{} platform, {} configuration, and packaging flags applied.",
            resolved.unreal_config.platform,
            resolved.unreal_config.configuration.as_str()
        ),
        value_preview: Some(format!(
            "{} · {}",
            resolved.unreal_config.platform,
            resolved.unreal_config.configuration.as_str()
        )),
    });

    // Clear foreign machine-only encryption key paths unless matched locally
    if let Some(existing) = matched {
        resolved.unreal_config.sign_pak_key_file = existing.unreal_config.sign_pak_key_file.clone();
        resolved.unreal_config.package_encryption_key_file =
            existing.unreal_config.package_encryption_key_file.clone();
        resolved.steam_config.steam_sdk_path_override =
            existing.steam_config.steam_sdk_path_override.clone();
        resolved.git_config.worktree_path = existing.git_config.worktree_path.clone();
        resolved.git_config.keep_build_copy = existing.git_config.keep_build_copy;
        keep_local_steam_paths(&mut resolved.steam_config, &existing.steam_config);
    } else {
        if !resolved.unreal_config.sign_pak_key_file.trim().is_empty()
            && !Path::new(resolved.unreal_config.sign_pak_key_file.trim()).is_file()
        {
            resolved.unreal_config.sign_pak_key_file.clear();
        }
        if !resolved
            .unreal_config
            .package_encryption_key_file
            .trim()
            .is_empty()
            && !Path::new(resolved.unreal_config.package_encryption_key_file.trim()).is_file()
        {
            resolved.unreal_config.package_encryption_key_file.clear();
        }
        if !resolved.steam_config.steam_sdk_path_override.trim().is_empty()
            && !Path::new(resolved.steam_config.steam_sdk_path_override.trim()).exists()
        {
            resolved.steam_config.steam_sdk_path_override.clear();
        }
        resolved.git_config.worktree_path.clear();
        resolved.git_config.keep_build_copy = false;
        drop_missing_steam_paths(&mut resolved.steam_config);
    }

    // 4. Smart Versioning reconciliation
    versioning::reconcile_imported_versioning(matched, &mut resolved, &env.history);
    let next_ver_preview = format!(
        "v{}.{}.{}{} (#{})",
        resolved.version_config.major,
        resolved.version_config.minor,
        resolved.version_config.patch,
        if resolved.version_config.pre_release.trim().is_empty() {
            String::new()
        } else {
            format!("-{}", resolved.version_config.pre_release.trim())
        },
        resolved.version_config.build_number
    );
    items.push(ProfileImportReviewItem {
        id: "version.smart".to_string(),
        category: "version".to_string(),
        status: ImportItemStatus::AutoFilled,
        title_pt: "Versionamento inteligente sincronizado".to_string(),
        title_en: "Smart versioning synchronized".to_string(),
        detail_pt: "Âncora portátil comparada com o histórico local para continuar a numeração sem colisões.".to_string(),
        detail_en: "Portable version anchor merged with local history to continue without build collisions.".to_string(),
        value_preview: Some(next_ver_preview),
    });

    // 5. Git configuration
    let branch_label = resolved.git_config.chosen_branch().unwrap_or("Branch padrão").to_string();
    items.push(ProfileImportReviewItem {
        id: "git.config".to_string(),
        category: "git".to_string(),
        status: ImportItemStatus::AutoFilled,
        title_pt: "Regras de Git, branch e tags".to_string(),
        title_en: "Git sync, branch & tags rules".to_string(),
        detail_pt: "Modo de sincronização, LFS e política de alterações locais prontos.".to_string(),
        detail_en: "Sync mode, LFS, and dirty working tree policy ready.".to_string(),
        value_preview: Some(branch_label),
    });

    // 6. Output / Google Drive Cloud resolution
    let uses_auto_cloud_staging = cloud_storage::uses_auto_cloud_staging(&resolved.output_config);
    let mut needs_output_root_dir = false;
    let mut cloud_account_state = "not_used".to_string();

    if resolved.output_config.cloud_target.mode == OutputDestinationMode::GoogleDrive {
        let drive_accounts: Vec<_> = env
            .settings
            .cloud_accounts
            .iter()
            .filter(|a| a.provider == CloudProviderKind::GoogleDrive)
            .collect();

        let exact_id = resolved.output_config.cloud_target.account_id.trim().to_string();
        if !exact_id.is_empty() && drive_accounts.iter().any(|a| a.id == exact_id) {
            cloud_account_state = "ok".to_string();
        } else if drive_accounts.len() == 1 {
            resolved.output_config.cloud_target.account_id = drive_accounts[0].id.clone();
            cloud_account_state = "auto_bound".to_string();
        } else if drive_accounts.len() > 1 {
            resolved.output_config.cloud_target.account_id.clear();
            cloud_account_state = "choose_account".to_string();
        } else {
            resolved.output_config.cloud_target.account_id.clear();
            cloud_account_state = "connect_account".to_string();
        }

        let target_dest = if !resolved
            .output_config
            .cloud_target
            .folder_path_label
            .trim()
            .is_empty()
        {
            resolved.output_config.cloud_target.folder_path_label.clone()
        } else if !resolved
            .output_config
            .cloud_target
            .drive_name
            .trim()
            .is_empty()
        {
            resolved.output_config.cloud_target.drive_name.clone()
        } else {
            "Google Drive".to_string()
        };

        match cloud_account_state.as_str() {
            "ok" | "auto_bound" => {
                items.push(ProfileImportReviewItem {
                    id: "cloud.drive".to_string(),
                    category: "cloud".to_string(),
                    status: ImportItemStatus::AutoFilled,
                    title_pt: if resolved.output_config.cloud_target.is_shared_drive {
                        "Google Drive Compartilhado pronto (0 GB pessoal)".to_string()
                    } else {
                        "Destino Google Drive vinculado automaticamente".to_string()
                    },
                    title_en: if resolved.output_config.cloud_target.is_shared_drive {
                        "Google Shared Drive ready (0 GB personal)".to_string()
                    } else {
                        "Google Drive destination bound automatically".to_string()
                    },
                    detail_pt: if cloud_account_state == "auto_bound" {
                        "Vinculado automaticamente à conta Google Drive conectada neste PC.".to_string()
                    } else {
                        "Conta e pasta remota validadas e prontas para envio.".to_string()
                    },
                    detail_en: if cloud_account_state == "auto_bound" {
                        "Automatically linked to the Google Drive account connected on this PC.".to_string()
                    } else {
                        "Account and remote folder verified and ready to upload.".to_string()
                    },
                    value_preview: Some(target_dest),
                });
            }
            "choose_account" => {
                items.push(ProfileImportReviewItem {
                    id: "cloud.drive".to_string(),
                    category: "cloud".to_string(),
                    status: ImportItemStatus::NeedsInput,
                    title_pt: "Escolher qual conta Google Drive usar".to_string(),
                    title_en: "Choose which Google Drive account to use".to_string(),
                    detail_pt: format!(
                        "Você tem {} contas Google Drive neste PC — escolha abaixo qual enviar para \"{}\".",
                        drive_accounts.len(),
                        target_dest
                    ),
                    detail_en: format!(
                        "You have {} Google Drive accounts on this PC — pick which one uploads to \"{}\".",
                        drive_accounts.len(),
                        target_dest
                    ),
                    value_preview: Some(target_dest),
                });
            }
            _ => {
                items.push(ProfileImportReviewItem {
                    id: "cloud.drive".to_string(),
                    category: "cloud".to_string(),
                    status: ImportItemStatus::SecurityOmitted,
                    title_pt: "Conectar sua conta Google Drive neste PC".to_string(),
                    title_en: "Connect your Google Drive account on this PC".to_string(),
                    detail_pt: format!(
                        "Tokens OAuth/Service Account nunca vão no JSON por segurança. Conecte em Destino das builds para enviar direto para \"{}\".",
                        target_dest
                    ),
                    detail_en: format!(
                        "OAuth/Service Account tokens are never exported for security. Connect in the Cloud tab to upload to \"{}\".",
                        target_dest
                    ),
                    value_preview: Some(target_dest),
                });
            }
        }
    }

    if uses_auto_cloud_staging {
        resolved.output_config.output_root_dir.clear();
        resolved.output_config.zip_output_dir.clear();
        items.push(ProfileImportReviewItem {
            id: "output.staging".to_string(),
            category: "output".to_string(),
            status: ImportItemStatus::AutoFilled,
            title_pt: "Pasta temporária automática (zero configuração local)".to_string(),
            title_en: "Automatic temporary staging (zero local setup)".to_string(),
            detail_pt: "Usa %TEMP%\\UnrealBuildStudio\\CloudStaging e apaga automaticamente após enviar ao Google Drive.".to_string(),
            detail_en: "Uses %TEMP%\\UnrealBuildStudio\\CloudStaging and auto-cleans right after Google Drive upload.".to_string(),
            value_preview: Some("Auto Temp → Google Drive".to_string()),
        });
    } else {
        let local_root = matched
            .map(|m| m.output_config.output_root_dir.trim().to_string())
            .filter(|s| !s.is_empty())
            .or_else(|| {
                let d = env.settings.default_builds_root.trim();
                if d.is_empty() {
                    None
                } else {
                    Some(d.to_string())
                }
            })
            .or_else(|| {
                let imported_root = resolved.output_config.output_root_dir.trim();
                if !imported_root.is_empty() && Path::new(imported_root).exists() {
                    Some(imported_root.to_string())
                } else {
                    None
                }
            });

        if let Some(root) = local_root {
            resolved.output_config.output_root_dir = root.clone();
            if let Some(m) = matched {
                resolved.output_config.zip_output_dir = m.output_config.zip_output_dir.clone();
            } else {
                resolved.output_config.zip_output_dir.clear();
            }
            items.push(ProfileImportReviewItem {
                id: "output.root".to_string(),
                category: "output".to_string(),
                status: ImportItemStatus::AutoFilled,
                title_pt: "Pasta local de saída definida".to_string(),
                title_en: "Local output folder set".to_string(),
                detail_pt: "Usando sua pasta local padrão de builds (você pode ajustar se preferir).".to_string(),
                detail_en: "Using your default local builds folder (you can adjust it if desired).".to_string(),
                value_preview: Some(root),
            });
        } else {
            resolved.output_config.output_root_dir.clear();
            resolved.output_config.zip_output_dir.clear();
            needs_output_root_dir = true;
            items.push(ProfileImportReviewItem {
                id: "output.root".to_string(),
                category: "output".to_string(),
                status: ImportItemStatus::NeedsInput,
                title_pt: "Escolher pasta de saída das builds no seu PC".to_string(),
                title_en: "Choose local build output folder on your PC".to_string(),
                detail_pt: "A pasta do PC de origem não existe aqui — selecione onde salvar as builds localmente.".to_string(),
                detail_en: "The source PC folder does not exist here — choose where to save local builds.".to_string(),
                value_preview: None,
            });
        }
    }

    // 7. Steam configuration & security-omitted credentials
    let uses_steam = resolved.steam_config.enabled_in_pipeline
        || !resolved.steam_config.app_id.trim().is_empty();
    let needs_steam_credentials = uses_steam && !env.existing_steam_configured;

    if uses_steam {
        items.push(ProfileImportReviewItem {
            id: "steam.config".to_string(),
            category: "steam".to_string(),
            status: ImportItemStatus::AutoFilled,
            title_pt: "Steam AppID, Depots e Branch importados".to_string(),
            title_en: "Steam AppID, Depots & Branch imported".to_string(),
            detail_pt: format!(
                "{} depot(s) e branch Steam prontos para SteamPipe.",
                resolved.steam_config.depots.len()
            ),
            detail_en: format!(
                "{} depot(s) and Steam branch ready for SteamPipe.",
                resolved.steam_config.depots.len()
            ),
            value_preview: Some(format!(
                "App {} · {}",
                if resolved.steam_config.app_id.trim().is_empty() {
                    "—"
                } else {
                    resolved.steam_config.app_id.trim()
                },
                if resolved.steam_config.set_live_branch.trim().is_empty() {
                    "sem branch live"
                } else {
                    resolved.steam_config.set_live_branch.trim()
                }
            )),
        });

        if env.existing_steam_configured {
            items.push(ProfileImportReviewItem {
                id: "steam.secrets".to_string(),
                category: "steam".to_string(),
                status: ImportItemStatus::AutoFilled,
                title_pt: "Login Steam já salvo no seu Cofre DPAPI".to_string(),
                title_en: "Steam login already saved in your DPAPI vault".to_string(),
                detail_pt: "Suas credenciais locais foram preservadas com segurança.".to_string(),
                detail_en: "Your local credentials were safely preserved.".to_string(),
                value_preview: Some("Cofre DPAPI OK".to_string()),
            });
        } else {
            items.push(ProfileImportReviewItem {
                id: "steam.secrets".to_string(),
                category: "steam".to_string(),
                status: ImportItemStatus::SecurityOmitted,
                title_pt: "Usuário e senha Steam (omitidos por segurança)".to_string(),
                title_en: "Steam username & password (omitted for security)".to_string(),
                detail_pt: "Credenciais Steam nunca são exportadas no JSON. Conecte a conta pelo card do projeto.".to_string(),
                detail_en: "Steam credentials are never exported in JSON. Fill them below or later in Steam & Depots.".to_string(),
                value_preview: None,
            });
        }
    }

    // 8. Webhooks (targets imported, secret URLs omitted)
    let mut webhook_prompts = Vec::new();
    for t in &resolved.notification_config.targets {
        let already = env.configured_webhooks.contains_key(&t.id);
        let masked = env
            .configured_webhooks
            .get(&t.id)
            .cloned()
            .flatten();
        webhook_prompts.push(ImportWebhookPrompt {
            target_id: t.id.clone(),
            label: t.label.clone(),
            provider: t.provider.clone(),
            already_configured: already,
            masked_url: masked,
        });
    }
    if !webhook_prompts.is_empty() {
        let missing_wh = webhook_prompts.iter().filter(|w| !w.already_configured).count();
        if missing_wh == 0 {
            items.push(ProfileImportReviewItem {
                id: "notifications.webhooks".to_string(),
                category: "notifications".to_string(),
                status: ImportItemStatus::AutoFilled,
                title_pt: "Webhooks preservados no seu Cofre DPAPI".to_string(),
                title_en: "Webhooks preserved in your DPAPI vault".to_string(),
                detail_pt: format!(
                    "{} destino(s) de notificação com URL já configurada localmente.",
                    webhook_prompts.len()
                ),
                detail_en: format!(
                    "{} notification target(s) already have local webhook URLs.",
                    webhook_prompts.len()
                ),
                value_preview: Some(format!("{} ativo(s)", webhook_prompts.len())),
            });
        } else {
            items.push(ProfileImportReviewItem {
                id: "notifications.webhooks".to_string(),
                category: "notifications".to_string(),
                status: ImportItemStatus::SecurityOmitted,
                title_pt: "URLs de Webhook (omitidas por segurança)".to_string(),
                title_en: "Webhook URLs (omitted for security)".to_string(),
                detail_pt: format!(
                    "{} destino(s) importado(s) sem URL secreta — cole abaixo se quiser notificar Discord/Slack neste PC.",
                    missing_wh
                ),
                detail_en: format!(
                    "{} target(s) imported without secret URL — paste below to enable Discord/Slack alerts on this PC.",
                    missing_wh
                ),
                value_preview: Some(format!("{missing_wh} pendente(s)")),
            });
        }
    }

    // 9. GitHub PAT (global optional secret)
    if !env.has_github_pat {
        items.push(ProfileImportReviewItem {
            id: "git.pat".to_string(),
            category: "git".to_string(),
            status: ImportItemStatus::OptionalChoice,
            title_pt: "GitHub PAT global (opcional / omitido por segurança)".to_string(),
            title_en: "Global GitHub PAT (optional / omitted for security)".to_string(),
            detail_pt: "Necessário apenas para listar PRs/repositórios privados pela API do GitHub. Você pode colar abaixo ou pular.".to_string(),
            detail_en: "Only needed to inspect private GitHub repos via API. Paste below or skip.".to_string(),
            value_preview: None,
        });
    }

    ProfileImportPreview {
        resolved_profile: resolved,
        source_name: parsed.source_name,
        source_project_file: source_uproject_file,
        exported_by: parsed.exported_by,
        exported_by_role: parsed.exported_by_role,
        exported_at: parsed.exported_at,
        matched_profile_id: matched.map(|m| m.id.clone()),
        matched_profile_name: matched.map(|m| m.name.clone()),
        uproject_resolution,
        matched_engine_label,
        uses_auto_cloud_staging,
        needs_uproject_path,
        needs_output_root_dir,
        cloud_account_state,
        needs_steam_credentials,
        has_steam_credentials_locally: env.existing_steam_configured,
        has_github_pat_locally: env.has_github_pat,
        webhook_prompts,
        items,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{CloudAccount, CloudAuthKind};

    fn sample_google_account(id: &str) -> CloudAccount {
        CloudAccount {
            id: id.to_string(),
            provider: CloudProviderKind::GoogleDrive,
            auth_kind: CloudAuthKind::GoogleOAuth,
            label: "Workspace Layoff".to_string(),
            email: "dev@gmail.com".to_string(),
            quota_used_bytes: None,
            quota_limit_bytes: None,
            shared_drives_count: 1,
            connected_at: String::new(),
            last_verified_at: None,
        }
    }

    #[test]
    fn preview_auto_resolves_project_cloud_account_and_temp_staging() {
        let mut source = storage::create_blank_profile("Egg Smash", "F:\\OtherPc\\Builds");
        source.uproject_path = "F:\\OtherPc\\EggSmashGame\\EggSmash.uproject".to_string();
        source.output_config.organize_builds = true;
        source.output_config.organization_pattern = "{Date}-{Platform}-v{Version}".to_string();
        source.output_config.create_zip = true;
        source.output_config.delete_folder_after_zip = true;
        source.output_config.zip_name_pattern = "{ProjectName}_v{Version}.zip".to_string();
        source.output_config.cloud_target.mode = OutputDestinationMode::GoogleDrive;
        source.output_config.cloud_target.account_id = "other-pc-account-uuid".to_string();
        source.output_config.cloud_target.drive_id = "0AFShared".to_string();
        source.output_config.cloud_target.drive_name = "Builds Layoff Studios".to_string();
        source.output_config.cloud_target.is_shared_drive = true;
        source.output_config.cloud_target.delete_local_after_upload = true;
        source.steam_config.enabled_in_pipeline = true;
        source.steam_config.app_id = "4601710".to_string();

        let env_json = serde_json::to_string(&storage::build_export_envelope_signed(&source, None))
            .unwrap();
        let parsed = parse_import_envelope(&env_json).unwrap();

        let mut settings = storage::default_global_settings();
        settings.cloud_accounts.push(sample_google_account("my-pc-acc"));

        let discovered = vec![DiscoveredUnrealProject {
            project_name: "EggSmash".to_string(),
            display_name: "Egg Smash".to_string(),
            uproject_path: "D:\\Games\\EggSmash\\EggSmash.uproject".to_string(),
            project_dir: "D:\\Games\\EggSmash".to_string(),
            engine_association: "5.9".to_string(),
            matched_engine_id: None,
            has_cpp_source: true,
            has_repo_config: false,
            engine_kind: crate::models::ProjectEngineKind::Launcher,
        }];

        let preview = build_import_preview(
            parsed,
            LocalEnvironmentSnapshot {
                existing_profiles: Vec::new(),
                settings,
                history: Vec::new(),
                engines: Vec::new(),
                discovered_projects: discovered,
                has_github_pat: true,
                existing_steam_configured: false,
                configured_webhooks: std::collections::HashMap::new(),
            },
        );

        assert_eq!(preview.uproject_resolution, "auto_discovered");
        assert_eq!(
            preview.resolved_profile.uproject_path,
            "D:\\Games\\EggSmash\\EggSmash.uproject"
        );
        assert!(preview.uses_auto_cloud_staging);
        assert!(!preview.needs_output_root_dir);
        assert!(preview.resolved_profile.output_config.output_root_dir.is_empty());
        assert!(preview.resolved_profile.output_config.organize_builds);
        assert_eq!(
            preview.resolved_profile.output_config.organization_pattern,
            "{Date}-{Platform}-v{Version}"
        );
        assert!(preview.resolved_profile.output_config.delete_folder_after_zip);
        assert_eq!(
            preview.resolved_profile.output_config.zip_name_pattern,
            "{ProjectName}_v{Version}.zip"
        );
        assert_eq!(preview.cloud_account_state, "auto_bound");
        assert_eq!(
            preview.resolved_profile.output_config.cloud_target.account_id,
            "my-pc-acc"
        );
        assert!(preview.needs_steam_credentials);
    }

    #[test]
    fn preview_matches_existing_hub_profile_and_preserves_local_secrets() {
        let mut local = storage::create_blank_profile("Egg Smash", "D:\\LocalBuilds");
        local.id = "local-hub-id".to_string();
        local.uproject_path = "D:\\Projects\\EggSmash\\EggSmash.uproject".to_string();
        local.steam_config.app_id = "4601710".to_string();

        let mut exported = storage::create_blank_profile("Egg Smash", "Z:\\Foreign\\Builds");
        exported.uproject_path = "Z:\\Foreign\\EggSmash.uproject".to_string();
        exported.steam_config.app_id = "4601710".to_string();
        exported.steam_config.enabled_in_pipeline = true;

        let raw = serde_json::to_string(&storage::build_export_envelope_signed(&exported, None))
            .unwrap();
        let parsed = parse_import_envelope(&raw).unwrap();

        let preview = build_import_preview(
            parsed,
            LocalEnvironmentSnapshot {
                existing_profiles: vec![local],
                settings: storage::default_global_settings(),
                history: Vec::new(),
                engines: Vec::new(),
                discovered_projects: Vec::new(),
                has_github_pat: true,
                existing_steam_configured: true,
                configured_webhooks: std::collections::HashMap::new(),
            },
        );

        assert_eq!(preview.matched_profile_id.as_deref(), Some("local-hub-id"));
        assert_eq!(preview.uproject_resolution, "existing_profile");
        assert_eq!(
            preview.resolved_profile.output_config.output_root_dir,
            "D:\\LocalBuilds"
        );
        assert!(!preview.needs_steam_credentials);
        assert!(preview.has_steam_credentials_locally);
    }
}
