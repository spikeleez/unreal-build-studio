use crate::models::{BuildProfile, GlobalSettings, VersionChoice, VersionOutlook, VersionPreview};
use crate::storage;
use crate::version_history::VersionHistory;
use std::path::PathBuf;

#[derive(Debug, Clone)]
pub(crate) struct VersionService {
    data_dir: PathBuf,
}

impl VersionService {
    pub(crate) fn new(data_dir: PathBuf) -> Self {
        Self { data_dir }
    }

    /// The next version of a project and the builds behind it. `refresh` visits the team's cloud folder.
    pub(crate) fn outlook(&self, profile_id: &str, refresh: bool) -> Result<VersionOutlook, String> {
        let (profile, settings) = self.load(profile_id)?;
        self.history().outlook(&profile, &settings, refresh)
    }

    pub(crate) fn preview(&self, profile_id: &str, choice: &VersionChoice) -> Result<VersionPreview, String> {
        let (profile, settings) = self.load(profile_id)?;
        self.history().preview(&profile, &settings, choice)
    }

    fn history(&self) -> VersionHistory {
        VersionHistory::new(self.data_dir.clone())
    }

    fn load(&self, profile_id: &str) -> Result<(BuildProfile, GlobalSettings), String> {
        Ok((storage::get_profile(&self.data_dir, profile_id)?, storage::load_settings(&self.data_dir)?))
    }
}
