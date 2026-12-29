use crate::models::{
    ArtifactCleanupResult, BuildHistoryEntry, BuildLogSummary, BuildProfile, DiskVolumeInfo,
    GlobalSettings, PackagedBuild,
};
use crate::services::PluginService;
use crate::{build_packages, cloud_storage, log_summary, output_mgr, plugins, storage};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone)]
pub(crate) struct HistoryService {
    data_dir: PathBuf,
}

impl HistoryService {
    pub(crate) fn new(data_dir: PathBuf) -> Self {
        Self { data_dir }
    }

    pub(crate) fn list(&self) -> Result<Vec<BuildHistoryEntry>, String> {
        storage::load_history(&self.data_dir)
    }

    /// Builds of a project that can still be sent to Steam, newest first.
    pub(crate) fn packages(&self, profile_id: &str) -> Result<Vec<PackagedBuild>, String> {
        let history = self.list()?;
        Ok(build_packages::list_packages(profile_id, &history, &|path| path.exists()))
    }

    /// Builds of a project that teammates left in the cloud. Empty when the project does not use it.
    pub(crate) fn cloud_packages(&self, profile_id: &str) -> Result<Vec<PackagedBuild>, String> {
        let profile = storage::get_profile(&self.data_dir, profile_id)?;
        if !cloud_storage::is_cloud_upload_configured(&profile) {
            return Ok(Vec::new());
        }
        let settings = storage::load_settings(&self.data_dir)?;
        let archives = cloud_storage::build_archives::list_build_archives(&self.data_dir, &profile, &settings)?;
        Ok(build_packages::packages_from_archives(archives, &self.list()?))
    }

    pub(crate) fn delete_entry(&self, id: &str) -> Result<Vec<BuildHistoryEntry>, String> {
        storage::delete_history_entry(&self.data_dir, id)
    }

    pub(crate) fn clear(&self) -> Result<(), String> {
        storage::clear_history(&self.data_dir)
    }

    pub(crate) fn set_pinned(
        &self,
        id: &str,
        pinned: bool,
    ) -> Result<Vec<BuildHistoryEntry>, String> {
        storage::toggle_pin_history_entry(&self.data_dir, id, pinned)
    }

    pub(crate) fn disk_volume_info(&self, root_path: &str) -> DiskVolumeInfo {
        let history = storage::load_history(&self.data_dir).unwrap_or_default();
        output_mgr::collect_disk_volume_info(root_path, &history)
    }

    pub(crate) fn delete_artifacts(&self, ids: &[String]) -> Result<ArtifactCleanupResult, String> {
        let profiles = storage::list_profiles(&self.data_dir).unwrap_or_default();
        let settings = storage::load_settings(&self.data_dir).ok();
        let mut stop_roots = artifact_stop_roots(&profiles, settings.as_ref());
        if let Some(settings) = &settings {
            let hub_plugins = PluginService::new(self.data_dir.clone()).list().unwrap_or_default();
            stop_roots.extend(
                hub_plugins
                    .iter()
                    .map(|plugin| plugins::output_root(&plugin.package_config, &settings.default_builds_root)),
            );
        }
        storage::modify_history(&self.data_dir, |history| {
            output_mgr::delete_artifacts_for_entries(history, ids, &stop_roots)
        })
    }
}

pub(crate) fn read_log_file(log_path: &str) -> Result<String, String> {
    fs::read_to_string(log_path).map_err(|e| format!("Não foi possível abrir log: {e}"))
}

pub(crate) fn summarize_log_file(log_path: &str) -> Result<BuildLogSummary, String> {
    read_log_file(log_path).map(|content| log_summary::summarize_log(&content))
}

/// Output roots that artifact cleanup must never climb above when pruning empty folders.
fn artifact_stop_roots(
    profiles: &[BuildProfile],
    settings: Option<&GlobalSettings>,
) -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = profiles
        .iter()
        .map(|p| output_mgr::resolve_root_dir(&p.output_config.output_root_dir))
        .collect();
    if let Some(settings) = settings {
        roots.push(output_mgr::resolve_root_dir(&settings.default_builds_root));
    }
    roots
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stop_roots_cover_profiles_and_default_root() {
        let mut first = storage::create_blank_profile("A", "D:\\Builds\\A");
        first.output_config.output_root_dir = "D:\\Builds\\A".to_string();
        let mut second = storage::create_blank_profile("B", "E:\\Builds\\B");
        second.output_config.output_root_dir = "E:\\Builds\\B".to_string();
        let mut settings = storage::default_global_settings();
        settings.default_builds_root = "F:\\Builds".to_string();

        let roots = artifact_stop_roots(&[first, second], Some(&settings));
        assert_eq!(roots.len(), 3);
        assert_eq!(roots[2], output_mgr::resolve_root_dir("F:\\Builds"));
    }

    #[test]
    fn stop_roots_without_settings_use_profiles_only() {
        let profile = storage::create_blank_profile("A", "D:\\Builds");
        assert_eq!(artifact_stop_roots(&[profile], None).len(), 1);
    }

    #[test]
    fn missing_log_reports_friendly_error() {
        let missing =
            std::env::temp_dir().join(format!("ubs_missing_{}.log", uuid::Uuid::new_v4()));
        let err = read_log_file(&missing.to_string_lossy()).unwrap_err();
        assert!(err.starts_with("Não foi possível abrir log"));
    }
}
