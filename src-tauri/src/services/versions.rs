use crate::models::{BuildProfile, VersionChoice, VersionOutlook, VersionPreview};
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
    pub(crate) fn outlook(&self, profile: &BuildProfile, refresh: bool) -> Result<VersionOutlook, String> {
        let settings = storage::load_settings(&self.data_dir)?;
        self.history().outlook(profile, &settings, refresh)
    }

    pub(crate) fn preview(&self, profile: &BuildProfile, choice: &VersionChoice) -> Result<VersionPreview, String> {
        let settings = storage::load_settings(&self.data_dir)?;
        self.history().preview(profile, &settings, choice)
    }

    fn history(&self) -> VersionHistory {
        VersionHistory::new(self.data_dir.clone())
    }
}
