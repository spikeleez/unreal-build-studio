pub mod google_drive;

use crate::models::{
    BuildProfile, CloudAccount, CloudAccountSecret, CloudDriveRoot, CloudProviderKind,
    CloudRemoteFolder, CloudUploadRecord, CloudUploadTarget, GlobalSettings, OutputConfig,
    OutputDestinationMode,
};
use crate::{output_mgr, vault};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone)]
pub struct CloudAccountProbe {
    pub email: String,
    pub quota_used_bytes: Option<u64>,
    pub quota_limit_bytes: Option<u64>,
    pub shared_drives_count: usize,
}

/// Extensible strategy trait for cloud storage uploaders (Google Drive now; Dropbox, S3/R2, OneDrive next).
pub trait CloudStorageProvider: Send + Sync {
    #[allow(dead_code)]
    fn kind(&self) -> CloudProviderKind;
    fn probe_account(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
    ) -> Result<CloudAccountProbe, String>;
    fn list_drives(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
    ) -> Result<Vec<CloudDriveRoot>, String>;
    fn list_folders(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
        drive_id: Option<&str>,
        parent_folder_id: &str,
    ) -> Result<Vec<CloudRemoteFolder>, String>;
    fn create_folder(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
        drive_id: Option<&str>,
        parent_folder_id: &str,
        name: &str,
    ) -> Result<CloudRemoteFolder, String>;
    fn upload_file(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
        target: &CloudUploadTarget,
        local_path: &Path,
        remote_name: &str,
        on_progress: &mut dyn FnMut(u64, u64),
    ) -> Result<CloudUploadRecord, String>;
}

pub fn provider_for(kind: CloudProviderKind) -> Result<Box<dyn CloudStorageProvider>, String> {
    match kind {
        CloudProviderKind::GoogleDrive => Ok(Box::new(google_drive::GoogleDriveStorageProvider)),
        _ => Err("Provedor de nuvem ainda não suportado para upload direto.".to_string()),
    }
}

pub fn is_cloud_upload_configured(profile: &BuildProfile) -> bool {
    let ct = &profile.output_config.cloud_target;
    ct.mode == OutputDestinationMode::GoogleDrive
        && (!ct.account_id.trim().is_empty()
            || !ct.drive_id.trim().is_empty()
            || !ct.folder_id.trim().is_empty())
}

/// Returns true when the profile targets direct cloud upload with automatic local cleanup,
/// allowing the app to stage builds in an ephemeral OS temporary folder with zero manual local path setup.
pub fn uses_auto_cloud_staging(cfg: &OutputConfig) -> bool {
    cfg.cloud_target.mode != OutputDestinationMode::Manual
        && cfg.cloud_target.delete_local_after_upload
}

/// Per-machine temporary staging root used for ephemeral cloud builds.
pub fn resolve_auto_cloud_staging_root() -> PathBuf {
    std::env::temp_dir()
        .join("UnrealBuildStudio")
        .join("CloudStaging")
}

/// Resolves the connected cloud account for a build target.
/// Falls back automatically when an imported profile carries another teammate's local account ID
/// and this machine has exactly one Google Drive account connected.
pub(crate) fn resolve_cloud_account<'a>(
    settings: &'a GlobalSettings,
    target: &CloudUploadTarget,
) -> Result<(&'a CloudAccount, bool), String> {
    if !target.account_id.trim().is_empty() {
        if let Some(exact) = settings
            .cloud_accounts
            .iter()
            .find(|a| a.id == target.account_id)
        {
            return Ok((exact, false));
        }
    }

    let drive_accounts: Vec<&CloudAccount> = settings
        .cloud_accounts
        .iter()
        .filter(|a| a.provider == CloudProviderKind::GoogleDrive)
        .collect();

    if drive_accounts.len() == 1 {
        return Ok((drive_accounts[0], true));
    }

    if drive_accounts.is_empty() {
        Err(
            "Nenhuma conta Google Drive conectada neste PC. Conecte na aba Nuvem antes de rodar a build."
                .to_string(),
        )
    } else {
        Err(
            "A conta Google Drive salva neste perfil não existe neste PC e há mais de uma conta conectada. Selecione sua conta em Build & Unreal → Google Drive."
                .to_string(),
        )
    }
}

/// Uploads the finished build artifact (.zip, auto-zipping if needed) to the configured cloud provider.
#[allow(clippy::too_many_arguments)]
pub fn run_cloud_upload_stage(
    data_dir: &Path,
    profile: &BuildProfile,
    settings: &GlobalSettings,
    output_dir: &Path,
    zip_path: Option<&Path>,
    log: impl Fn(&str, &str),
    mut on_percent: impl FnMut(u8, String),
) -> Result<CloudUploadRecord, String> {
    let target = &profile.output_config.cloud_target;
    let (account, used_fallback) = resolve_cloud_account(settings, target)?;
    if used_fallback {
        log(
            "info",
            &format!(
                "Perfil portátil detectado: usando automaticamente a conta Google Drive conectada neste PC ({}).",
                account.label
            ),
        );
    }
    let secret = vault::get_cloud_account_secret(data_dir, &account.id)?.ok_or_else(|| {
        "Credenciais da conta de nuvem não encontradas no Cofre DPAPI. Reconecte na aba Nuvem."
            .to_string()
    })?;

    let provider = provider_for(account.provider)?;

    // Ensure we have a single .zip file to upload cleanly
    let mut temp_zip: Option<PathBuf> = None;
    let upload_path: PathBuf = if let Some(existing_zip) = zip_path.filter(|p| p.is_file()) {
        existing_zip.to_path_buf()
    } else if output_dir.is_dir() {
        let folder_name = output_dir
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("UnrealBuild");
        let generated_zip = output_dir.with_file_name(format!("{folder_name}.zip"));
        log(
            "info",
            &format!(
                "Compactando build em {} para envio direto à nuvem...",
                generated_zip.display()
            ),
        );
        output_mgr::compress_folder_to_zip(output_dir, &generated_zip, |l, m| log(l, m))?;
        temp_zip = Some(generated_zip.clone());
        generated_zip
    } else {
        return Err("Pasta ou arquivo .zip da build não encontrado para envio à nuvem.".to_string());
    };

    let remote_name = upload_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Build.zip")
        .to_string();

    let drive_desc = if target.is_shared_drive {
        format!("{} (Drive Compartilhado · cota da empresa)", target.drive_name)
    } else if !target.drive_name.trim().is_empty() {
        target.drive_name.clone()
    } else {
        "Google Drive".to_string()
    };

    log(
        "info",
        &format!(
            "Enviando {remote_name} para {} → {} ({})...",
            account.label,
            if target.folder_path_label.trim().is_empty() {
                drive_desc.as_str()
            } else {
                target.folder_path_label.as_str()
            },
            if target.is_shared_drive {
                "0 GB do seu Drive pessoal"
            } else {
                "cota da conta conectada"
            }
        ),
    );

    let mut last_logged_step: u8 = 0;
    let record = provider.upload_file(
        account,
        &secret,
        target,
        &upload_path,
        &remote_name,
        &mut |sent, total| {
            let pct = if total > 0 {
                ((sent as f64 / total as f64) * 100.0).round() as u8
            } else {
                0
            };
            let sent_mb = sent as f64 / 1_048_576.0;
            let total_mb = total as f64 / 1_048_576.0;
            let msg = format!(
                "Enviando para nuvem: {pct}% ({sent_mb:.1} / {total_mb:.1} MB)"
            );
            on_percent(pct.min(100), msg.clone());
            if pct >= last_logged_step.saturating_add(15) || pct == 100 {
                last_logged_step = pct;
                log("info", &msg);
            }
        },
    )?;

    log(
        "success",
        &format!(
            "Upload concluído no Google Drive ({:.1} MB): {}",
            record.size_bytes as f64 / 1_048_576.0,
            record.web_view_link
        ),
    );

    // Cleanup temporary auto-created zip if user didn't request keeping a local zip
    if let Some(tz) = temp_zip {
        if !profile.output_config.create_zip || target.delete_local_after_upload {
            let _ = fs::remove_file(&tz);
        }
    }

    Ok(record)
}

/// Removes local build artifacts (output folder, optional zip, and empty parent folders)
/// when `delete_local_after_upload` is enabled.
///
/// Must run only after all downstream stages that consume `output_dir` (such as SteamPipe
/// upload and post-build hooks) have finished.
pub fn cleanup_local_artifacts_after_cloud_upload(
    cfg: &OutputConfig,
    output_dir: &Path,
    zip_path: Option<&Path>,
    log: impl Fn(&str, &str),
) {
    if !cfg.cloud_target.delete_local_after_upload {
        return;
    }

    if output_dir.is_dir() {
        if let Err(e) = fs::remove_dir_all(output_dir) {
            log(
                "warn",
                &format!("Build enviada à nuvem, mas não foi possível limpar pasta local: {e}"),
            );
        } else {
            log(
                "info",
                "Arquivos temporários locais removidos após conclusão da pipeline.",
            );
        }
    }
    if let Some(zp) = zip_path {
        if zp.is_file() {
            if let Err(e) = fs::remove_file(zp) {
                log(
                    "warn",
                    &format!("Não foi possível remover .zip local após envio à nuvem: {e}"),
                );
            }
        }
    }
    let stop_roots = vec![
        resolve_auto_cloud_staging_root(),
        output_mgr::resolve_effective_root_dir(cfg),
    ];
    output_mgr::prune_empty_ancestor_dirs(output_dir.parent(), &stop_roots);
    if let Some(zp) = zip_path {
        output_mgr::prune_empty_ancestor_dirs(zp.parent(), &stop_roots);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{CloudAuthKind, GlobalSettings};
    use crate::storage::default_global_settings;

    fn sample_account(id: &str, label: &str) -> CloudAccount {
        CloudAccount {
            id: id.to_string(),
            provider: CloudProviderKind::GoogleDrive,
            auth_kind: CloudAuthKind::GoogleOAuth,
            label: label.to_string(),
            email: format!("{id}@example.com"),
            quota_used_bytes: None,
            quota_limit_bytes: None,
            shared_drives_count: 1,
            connected_at: String::new(),
            last_verified_at: None,
        }
    }

    #[test]
    fn auto_staging_requires_cloud_mode_and_delete_local() {
        let mut cfg = OutputConfig {
            output_root_dir: "D:\\Builds".to_string(),
            folder_name_pattern: String::new(),
            retention_policy: crate::models::OutputRetentionPolicy::KeepLastN,
            keep_last_count: 1,
            create_zip: true,
            zip_name_pattern: String::new(),
            zip_output_dir: String::new(),
            organize_builds: false,
            organization_pattern: String::new(),
            date_format: crate::models::OutputDateFormat::DdMmYyyy,
            platform_format: crate::models::OutputPlatformFormat::Friendly,
            channel: String::new(),
            storage_target_ids: Vec::new(),
            cloud_target: CloudUploadTarget::default(),
        };
        assert!(!uses_auto_cloud_staging(&cfg));

        cfg.cloud_target.mode = OutputDestinationMode::GoogleDrive;
        assert!(!uses_auto_cloud_staging(&cfg));

        cfg.cloud_target.delete_local_after_upload = true;
        assert!(uses_auto_cloud_staging(&cfg));
    }

    #[test]
    fn portable_profile_falls_back_to_single_local_google_drive_account() {
        let mut settings: GlobalSettings = default_global_settings();
        settings
            .cloud_accounts
            .push(sample_account("local-acc-1", "Workspace Local"));

        let target = CloudUploadTarget {
            mode: OutputDestinationMode::GoogleDrive,
            account_id: "teammate-other-pc-uuid".to_string(),
            drive_id: "0AFSharedDrive".to_string(),
            ..Default::default()
        };

        let (resolved, used_fallback) = resolve_cloud_account(&settings, &target).unwrap();
        assert_eq!(resolved.id, "local-acc-1");
        assert!(used_fallback);
    }

    fn sample_output_config(root: &Path, delete_local: bool) -> OutputConfig {
        OutputConfig {
            output_root_dir: root.to_string_lossy().to_string(),
            folder_name_pattern: String::new(),
            retention_policy: crate::models::OutputRetentionPolicy::KeepLastN,
            keep_last_count: 1,
            create_zip: true,
            zip_name_pattern: String::new(),
            zip_output_dir: String::new(),
            organize_builds: false,
            organization_pattern: String::new(),
            date_format: crate::models::OutputDateFormat::DdMmYyyy,
            platform_format: crate::models::OutputPlatformFormat::Friendly,
            channel: String::new(),
            storage_target_ids: Vec::new(),
            cloud_target: CloudUploadTarget {
                mode: OutputDestinationMode::Manual,
                delete_local_after_upload: delete_local,
                ..Default::default()
            },
        }
    }

    #[test]
    fn cleanup_keeps_local_artifacts_when_flag_disabled() {
        let root = std::env::temp_dir().join(format!("ubs_cloud_keep_{}", uuid::Uuid::new_v4()));
        let output_dir = root.join("group").join("Build");
        let zip_path = root.join("group").join("Build.zip");
        fs::create_dir_all(&output_dir).unwrap();
        fs::write(output_dir.join("game.exe"), b"bin").unwrap();
        fs::write(&zip_path, b"zip").unwrap();

        let cfg = sample_output_config(&root, false);
        cleanup_local_artifacts_after_cloud_upload(&cfg, &output_dir, Some(&zip_path), |_, _| {});

        assert!(output_dir.is_dir());
        assert!(zip_path.is_file());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn cleanup_removes_output_zip_and_empty_group_when_flag_enabled() {
        let root = std::env::temp_dir().join(format!("ubs_cloud_clean_{}", uuid::Uuid::new_v4()));
        let group_dir = root.join("group");
        let output_dir = group_dir.join("Build");
        let zip_path = group_dir.join("Build.zip");
        fs::create_dir_all(&output_dir).unwrap();
        fs::write(output_dir.join("game.exe"), b"bin").unwrap();
        fs::write(&zip_path, b"zip").unwrap();

        let cfg = sample_output_config(&root, true);
        cleanup_local_artifacts_after_cloud_upload(&cfg, &output_dir, Some(&zip_path), |_, _| {});

        assert!(!output_dir.exists());
        assert!(!zip_path.exists());
        assert!(!group_dir.exists());
        assert!(root.is_dir());
        let _ = fs::remove_dir_all(&root);
    }
}
