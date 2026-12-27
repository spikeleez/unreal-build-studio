use super::{provider_for, resolve_cloud_account};
use crate::models::{BuildProfile, CloudUploadTarget, GlobalSettings};
use crate::vault;
use std::collections::BTreeMap;
use std::path::Path;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RemoteEntry {
    pub id: String,
    pub name: String,
    pub parent_id: String,
    pub is_folder: bool,
    pub size_bytes: u64,
    /// RFC 3339 in UTC, so two of them compare as text.
    pub created_at: String,
    pub modified_at: String,
    pub web_view_link: String,
    pub properties: BTreeMap<String, String>,
}

/// Browses and annotates what is below the folder a project uploads its builds to.
///
/// Records are empty files that carry data in their properties: every teammate sees them, whichever
/// account or app version they use.
pub trait RemoteCatalog {
    fn children(&self, parent_ids: &[String]) -> Result<Vec<RemoteEntry>, String>;
    fn create_folder(&self, parent_id: &str, name: &str) -> Result<RemoteEntry, String>;
    fn create_record(
        &self,
        parent_id: &str,
        name: &str,
        properties: &BTreeMap<String, String>,
    ) -> Result<RemoteEntry, String>;
    fn update_record(&self, id: &str, properties: &BTreeMap<String, String>) -> Result<(), String>;
    fn trash(&self, id: &str) -> Result<(), String>;
}

/// The catalog of the profile's upload folder, signed in with the account connected on this machine.
pub fn open_catalog(
    data_dir: &Path,
    profile: &BuildProfile,
    settings: &GlobalSettings,
) -> Result<Box<dyn RemoteCatalog>, String> {
    let target = &profile.output_config.cloud_target;
    let (account, _) = resolve_cloud_account(settings, target)?;
    let secret = vault::get_cloud_account_secret(data_dir, &account.id)?
        .ok_or_else(|| "Reconecte a conta em Ajustes > Google Drive e GitHub.".to_string())?;
    provider_for(account.provider)?.open_catalog(account, &secret, target)
}

pub fn upload_root_id(target: &CloudUploadTarget) -> &str {
    [target.folder_id.trim(), target.drive_id.trim()]
        .into_iter()
        .find(|id| !id.is_empty())
        .unwrap_or("root")
}

/// Builds sent straight to the top of a drive sit among files that have nothing to do with them.
pub fn uploads_to_drive_root(target: &CloudUploadTarget) -> bool {
    let root = upload_root_id(target);
    root == "root" || root == target.drive_id.trim()
}
