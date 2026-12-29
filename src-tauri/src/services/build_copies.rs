use crate::build_source::{
    clear_leftovers, inspect_build_copy, release_build_copy, remove_build_copy, BuildCopyLocation, BuildCopyStatus,
    ClearedCopies, PATIENT_ATTEMPTS,
};
use crate::models::{BuildProfile, GlobalSettings};
use crate::storage;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// How long to wait for a program that still holds a file of a finished build.
const RELEASE_RETRY_DELAYS: [Duration; 3] = [Duration::from_secs(20), Duration::from_secs(180), Duration::from_secs(900)];

/// The separate folder a project gets while a branch that is not open is built.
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
        Ok(inspect_build_copy(&self.location(&profile)?))
    }

    pub(crate) fn remove(&self, profile_id: &str) -> Result<BuildCopyStatus, String> {
        let profile = storage::get_profile(&self.data_dir, profile_id)?;
        let location = self.location(&profile)?;
        remove_build_copy(project_dir(&profile)?, &location)?;
        Ok(inspect_build_copy(&location))
    }

    /// Ends the copy the builds of a click used.
    pub(crate) fn release(
        profile: &BuildProfile,
        settings: &GlobalSettings,
        is_idle: impl Fn() -> bool + Send + 'static,
    ) {
        let Ok(project_dir) = project_dir(profile).map(Path::to_path_buf) else {
            return;
        };
        let location = BuildCopyLocation::for_profile(profile, settings);
        if release_build_copy(&project_dir, &location, PATIENT_ATTEMPTS).is_ok() {
            return;
        }
        std::thread::spawn(move || {
            for delay in RELEASE_RETRY_DELAYS {
                std::thread::sleep(delay);
                if is_idle() && release_build_copy(&project_dir, &location, 1).is_ok() {
                    return;
                }
            }
        });
    }

    /// Frees the disk space of a project that left the app. A folder chosen by the user stays.
    pub(crate) fn discard(&self, profile: &BuildProfile) -> Result<(), String> {
        let location = self.location(profile)?;
        if !location.is_managed() {
            return Ok(());
        }
        remove_build_copy(project_dir(profile)?, &location)
    }

    /// Deletes the copies no build uses anymore.
    pub(crate) fn clear_leftovers(&self, is_idle: &dyn Fn() -> bool) -> Result<ClearedCopies, String> {
        let settings = storage::load_settings(&self.data_dir)?;
        let profiles = storage::list_profiles(&self.data_dir)?;
        let mut roots: Vec<PathBuf> = profiles
            .iter()
            .flat_map(|profile| BuildCopyLocation::managed_roots(profile, &settings))
            .chain([PathBuf::from(settings.default_worktree_root.trim())])
            .collect();
        roots.sort();
        roots.dedup();
        let in_use: Vec<PathBuf> = profiles
            .iter()
            .filter(|profile| profile.git_config.keep_build_copy)
            .map(|profile| BuildCopyLocation::for_profile(profile, &settings).path)
            .collect();
        Ok(clear_leftovers(&roots, &in_use, is_idle))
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
        .ok_or_else(|| "Este projeto ainda não tem um .uproject.".to_string())
}
