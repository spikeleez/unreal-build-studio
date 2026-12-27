mod reservation;
mod shared;
mod snapshot;

pub use reservation::{describe_build, VersionRequest, VersionReservation};

use crate::cloud_storage::is_cloud_upload_configured;
use crate::models::{
    BuildProfile, GlobalSettings, KnownBuild, SharedVersionsState, SharedVersionsStatus, VersionChoice,
    VersionOutlook, VersionPreview,
};
use crate::storage;
use crate::versioning::{known_from_history, VersionSequence};
use shared::SharedBuilds;
use snapshot::SharedSnapshot;
use std::collections::HashSet;
use std::path::PathBuf;

const LISTED_BUILDS: usize = 30;

/// Builds made by this machine.
struct LocalBuilds {
    builds: Vec<KnownBuild>,
    /// Every run that finished here, including the ones that left no build.
    run_ids: HashSet<String>,
}

impl LocalBuilds {
    /// Adds what the team made, dropping the builds this machine already knows in more detail.
    fn with_shared(&self, shared: &[KnownBuild]) -> Vec<KnownBuild> {
        let is_known_here = |build: &KnownBuild| match &build.run_id {
            Some(run_id) => self.run_ids.contains(run_id),
            None => self.builds.iter().any(|local| describes_same_package(local, build)),
        };
        self.builds
            .iter()
            .chain(shared.iter().filter(|build| !is_known_here(build)))
            .cloned()
            .collect()
    }
}

/// Whether a file found in the cloud can be the build already described by `known`.
fn describes_same_package(known: &KnownBuild, file: &KnownBuild) -> bool {
    let agrees = |a: &Option<String>, b: &Option<String>| a.is_none() || b.is_none() || a == b;
    known.number == file.number
        && agrees(&known.configuration, &file.configuration)
        && agrees(&known.platform, &file.platform)
}

/// The versions a project already used, here and on the machines of the team.
#[derive(Debug, Clone)]
pub struct VersionHistory {
    data_dir: PathBuf,
}

impl VersionHistory {
    pub fn new(data_dir: PathBuf) -> Self {
        Self { data_dir }
    }

    /// The next version and the builds behind it. Without `refresh` the cloud is not visited.
    pub fn outlook(
        &self,
        profile: &BuildProfile,
        settings: &GlobalSettings,
        refresh: bool,
    ) -> Result<VersionOutlook, String> {
        let local = self.local_builds(profile)?;
        let (shared_builds, shared) = self.shared_builds(profile, settings, refresh);
        let cfg = &profile.version_config;
        let sequence = VersionSequence::new(cfg, local.with_shared(&shared_builds));
        let next = sequence.next();
        Ok(VersionOutlook {
            next: next.label(cfg),
            next_build_number: next.build_number,
            last: sequence.last().cloned(),
            builds: sequence.newest(LISTED_BUILDS),
            shared,
        })
    }

    /// What a choice would build, with what is known without visiting the cloud again.
    pub fn preview(
        &self,
        profile: &BuildProfile,
        settings: &GlobalSettings,
        choice: &VersionChoice,
    ) -> Result<VersionPreview, String> {
        let local = self.local_builds(profile)?;
        let (shared_builds, _) = self.shared_builds(profile, settings, false);
        let cfg = &profile.version_config;
        let sequence = VersionSequence::new(cfg, local.with_shared(&shared_builds));
        let version = sequence.resolve(choice)?;
        Ok(VersionPreview {
            version: version.label(cfg),
            build_number: version.build_number,
            existing: sequence.builds_with(&version.number()).into_iter().cloned().collect(),
        })
    }

    fn local_builds(&self, profile: &BuildProfile) -> Result<LocalBuilds, String> {
        let history = storage::load_history(&self.data_dir)?;
        let mut local = LocalBuilds { builds: Vec::new(), run_ids: HashSet::new() };
        for entry in history.into_iter().filter(|entry| entry.profile_id == profile.id) {
            local.builds.extend(known_from_history(&profile.version_config, &entry));
            local.run_ids.insert(entry.id);
        }
        Ok(local)
    }

    fn shared_builds(
        &self,
        profile: &BuildProfile,
        settings: &GlobalSettings,
        refresh: bool,
    ) -> (Vec<KnownBuild>, SharedVersionsStatus) {
        if !is_cloud_upload_configured(profile) {
            return Default::default();
        }
        let (state, error) = if refresh {
            match self.visit_cloud(profile, settings) {
                Ok(snapshot) => {
                    let status = SharedVersionsStatus {
                        state: SharedVersionsState::Synced,
                        checked_at: Some(snapshot.checked_at),
                        error: None,
                    };
                    return (snapshot.builds, status);
                }
                Err(error) => (SharedVersionsState::Offline, Some(error)),
            }
        } else {
            (SharedVersionsState::Cached, None)
        };
        let snapshot = SharedSnapshot::load(&self.data_dir, profile);
        let checked_at = snapshot.as_ref().map(|snapshot| snapshot.checked_at.clone());
        let builds = snapshot.map(|snapshot| snapshot.builds).unwrap_or_default();
        (builds, SharedVersionsStatus { state, checked_at, error })
    }

    fn visit_cloud(&self, profile: &BuildProfile, settings: &GlobalSettings) -> Result<SharedSnapshot, String> {
        let catalog = crate::cloud_storage::catalog::open_catalog(&self.data_dir, profile, settings)?;
        let builds = SharedBuilds::read(catalog.as_ref(), profile)?.known();
        let snapshot = SharedSnapshot::new(profile, builds);
        snapshot.save(&self.data_dir, &profile.id)?;
        Ok(snapshot)
    }
}

#[cfg(test)]
mod tests;
