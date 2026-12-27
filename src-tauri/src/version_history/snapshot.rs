use crate::cloud_storage::catalog::upload_root_id;
use crate::models::{BuildProfile, KnownBuild};
use crate::storage::write_atomic;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

const SNAPSHOT_DIR: &str = "shared-versions";
const MACHINE_ID_FILE: &str = "machine-id";

/// The team's builds as they were in the last visit to the cloud, for when it cannot be reached.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct SharedSnapshot {
    folder_id: String,
    version_template: String,
    pub(super) checked_at: String,
    pub(super) builds: Vec<KnownBuild>,
}

impl SharedSnapshot {
    pub(super) fn new(profile: &BuildProfile, builds: Vec<KnownBuild>) -> Self {
        Self {
            folder_id: upload_root_id(&profile.output_config.cloud_target).to_string(),
            version_template: profile.version_config.version_template.clone(),
            checked_at: Utc::now().to_rfc3339(),
            builds,
        }
    }

    /// Nothing when the project now uploads to another folder or writes its versions differently.
    pub(super) fn load(data_dir: &Path, profile: &BuildProfile) -> Option<Self> {
        let raw = fs::read_to_string(snapshot_path(data_dir, &profile.id)).ok()?;
        let snapshot: Self = serde_json::from_str(&raw).ok()?;
        let is_current = snapshot.folder_id == upload_root_id(&profile.output_config.cloud_target)
            && snapshot.version_template == profile.version_config.version_template;
        is_current.then_some(snapshot)
    }

    pub(super) fn save(&self, data_dir: &Path, profile_id: &str) -> Result<(), String> {
        let path = snapshot_path(data_dir, profile_id);
        let json = serde_json::to_string(self).map_err(|e| format!("Erro serializando as versões do Drive: {e}"))?;
        fs::create_dir_all(data_dir.join(SNAPSHOT_DIR))
            .and_then(|_| write_atomic(&path, json.as_bytes()))
            .map_err(|e| format!("Erro salvando as versões do Drive: {e}"))
    }
}

fn snapshot_path(data_dir: &Path, profile_id: &str) -> PathBuf {
    data_dir.join(SNAPSHOT_DIR).join(format!("{profile_id}.json"))
}

/// Tells this machine's records apart from the ones of the team.
pub(super) fn machine_id(data_dir: &Path) -> Result<String, String> {
    let path = data_dir.join(MACHINE_ID_FILE);
    if let Some(id) = fs::read_to_string(&path).ok().map(|raw| raw.trim().to_string()).filter(|id| !id.is_empty()) {
        return Ok(id);
    }
    let id = Uuid::new_v4().to_string();
    fs::create_dir_all(data_dir)
        .and_then(|_| write_atomic(&path, id.as_bytes()))
        .map_err(|e| format!("Erro salvando a identificação deste PC: {e}"))?;
    Ok(id)
}
