use crate::build_source::{inspect_build_copy, remove_build_copy, BuildCopyLocation, BuildCopyStatus};
use crate::models::BuildProfile;
use crate::storage;
use std::path::{Path, PathBuf};

/// The second folder a project gets when a branch that is not open is built.
#[derive(Debug, Clone)]
pub(crate) struct BuildCopyService {
    data_dir: PathBuf,
}

impl BuildCopyService {
    pub(crate) fn new(data_dir: PathBuf) -> Self {
        Self { data_dir }
    }

    pub(crate) fn status(&self, profile_id: &str) -> Result<BuildCopyStatus, String> {
        let profile = storage::get_profile(&self.data_dir, profile_id)?;
        Ok(inspect_build_copy(project_dir(&profile)?, &self.location(&profile)?))
    }

    pub(crate) fn remove(&self, profile_id: &str) -> Result<BuildCopyStatus, String> {
        let profile = storage::get_profile(&self.data_dir, profile_id)?;
        let location = self.location(&profile)?;
        remove_build_copy(project_dir(&profile)?, &location)?;
        Ok(inspect_build_copy(project_dir(&profile)?, &location))
    }

    /// Frees the disk space of a project that left the app. A folder chosen by the user stays.
    pub(crate) fn discard(&self, profile: &BuildProfile) -> Result<(), String> {
        let location = self.location(profile)?;
        if !location.is_managed() {
            return Ok(());
        }
        remove_build_copy(project_dir(profile)?, &location)
    }

    fn location(&self, profile: &BuildProfile) -> Result<BuildCopyLocation, String> {
        let settings = storage::load_settings(&self.data_dir)?;
        Ok(BuildCopyLocation::for_profile(profile, &settings))
    }
}

fn project_dir(profile: &BuildProfile) -> Result<&Path, String> {
    Path::new(profile.uproject_path.trim())
        .parent()
        .filter(|dir| !dir.as_os_str().is_empty())
        .ok_or_else(|| "Este perfil ainda não tem um projeto Unreal.".to_string())
}
