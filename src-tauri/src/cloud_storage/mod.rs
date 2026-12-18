pub mod google_drive;

use crate::models::{
    BuildProfile, CloudAccount, CloudAccountSecret, CloudDriveRoot, CloudProviderKind,
    CloudRemoteFolder, CloudUploadRecord, CloudUploadTarget, GlobalSettings,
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
    ct.mode == OutputDestinationMode::GoogleDrive && !ct.account_id.trim().is_empty()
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
    let account = settings
        .cloud_accounts
        .iter()
        .find(|a| a.id == target.account_id)
        .ok_or_else(|| {
            "Conta de nuvem configurada neste projeto não foi encontrada. Verifique a aba Nuvem."
                .to_string()
        })?;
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

    // Optional SSD cleanup after verified cloud upload
    if target.delete_local_after_upload {
        if output_dir.is_dir() {
            if let Err(e) = fs::remove_dir_all(output_dir) {
                log(
                    "warn",
                    &format!("Build enviada à nuvem, mas não foi possível limpar pasta local: {e}"),
                );
            } else {
                log(
                    "info",
                    "Pasta local da build removida após confirmação do upload na nuvem.",
                );
            }
        }
        if let Some(zp) = zip_path {
            if zp.is_file() {
                let _ = fs::remove_file(zp);
            }
        }
    }

    Ok(record)
}
