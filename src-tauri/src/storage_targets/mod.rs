mod copy;
mod detect;

pub use copy::{plan_copies, selected_targets};
pub use detect::{detect_synced_folders, DetectedSyncFolder};

use crate::models::{BuildProfile, GlobalSettings, StorageTarget, StoredBuildCopy};
use crate::storage;
use std::fs;
use std::path::Path;

pub fn validate_target(target: &StorageTarget) -> Result<(), String> {
    if target.label.trim().is_empty() {
        return Err("Dê um nome ao destino.".to_string());
    }
    let root = target.root_path.trim();
    if root.is_empty() {
        return Err("Informe a pasta do destino.".to_string());
    }
    if !Path::new(root).is_absolute() {
        return Err(format!("Use um caminho completo para o destino: {root}"));
    }
    Ok(())
}

/// Copies a finished build to the profile's storage targets and prunes older copies.
/// Failures are reported through `log` and never fail the run.
pub fn run_copy_stage(
    data_dir: &Path,
    profile: &BuildProfile,
    settings: &GlobalSettings,
    output_root: &Path,
    output_dir: &Path,
    zip_path: Option<&Path>,
    log: impl Fn(&str, &str),
) -> Vec<StoredBuildCopy> {
    let targets = selected_targets(
        &settings.storage_targets,
        &profile.output_config.storage_target_ids,
        &profile.output_config.channel,
    );
    if targets.is_empty() {
        log(
            "warn",
            "Nenhum destino ativo aceita este canal; cópia ignorada.",
        );
        return Vec::new();
    }
    let history = storage::load_history(data_dir).unwrap_or_default();
    let mut copies = Vec::new();
    for job in plan_copies(&targets, output_root, output_dir, zip_path) {
        log(
            "info",
            &format!(
                "Copiando para {}: {}",
                job.target.label,
                job.destination.display()
            ),
        );
        match copy::execute(&job) {
            Ok(bytes) => {
                log(
                    "success",
                    &format!(
                        "{} concluído ({:.1} MB).",
                        job.target.label,
                        bytes as f64 / 1_048_576.0
                    ),
                );
                copies.push(StoredBuildCopy {
                    target_id: job.target.id.clone(),
                    path: job.destination.to_string_lossy().to_string(),
                });
                prune_old_copies(&history, profile, job.target, &log);
            }
            Err(err) => log("warn", &format!("{}: {err}", job.target.label)),
        }
    }
    copies
}

fn prune_old_copies(
    history: &[crate::models::BuildHistoryEntry],
    profile: &BuildProfile,
    target: &StorageTarget,
    log: &impl Fn(&str, &str),
) {
    for victim in copy::retention_victims(history, &profile.id, target, Path::exists) {
        let removed = if victim.is_dir() {
            fs::remove_dir_all(&victim)
        } else {
            fs::remove_file(&victim)
        };
        match removed {
            Ok(()) => log(
                "info",
                &format!(
                    "Cópia antiga removida de {}: {}",
                    target.label,
                    victim.display()
                ),
            ),
            Err(e) => log("warn", &format!("Erro removendo {}: {e}", victim.display())),
        }
    }
}

#[tauri::command]
pub async fn detect_storage_targets() -> Result<Vec<DetectedSyncFolder>, String> {
    crate::services::run_blocking(|| Ok(detect_synced_folders())).await
}
