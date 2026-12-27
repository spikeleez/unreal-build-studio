use super::{describes_same_package, LocalBuilds};
use crate::cloud_storage::build_archives::{project_name_of, scan_archives};
use crate::cloud_storage::catalog::{upload_root_id, RemoteCatalog};
use crate::cloud_storage::version_registry::{RecordStatus, VersionRecord, VersionRegistry};
use crate::models::{BuildProfile, KnownBuild, KnownBuildSource};
use crate::versioning::VersionSequence;

/// What the team's cloud folder tells: the records of every build and the archives themselves.
pub(super) struct SharedBuilds<'a> {
    pub(super) registry: VersionRegistry<'a>,
    records: Vec<VersionRecord>,
    archives: Vec<KnownBuild>,
}

impl<'a> SharedBuilds<'a> {
    pub(super) fn read(catalog: &'a dyn RemoteCatalog, profile: &BuildProfile) -> Result<Self, String> {
        let scan = scan_archives(catalog, profile)?;
        let registry = VersionRegistry::new(
            catalog,
            upload_root_id(&profile.output_config.cloud_target),
            &scan.top_entries,
            &project_name_of(profile),
        );
        let records = registry.records()?;
        Ok(Self { registry, records, archives: scan.known_builds() })
    }

    pub(super) fn known(&self) -> Vec<KnownBuild> {
        let mut builds: Vec<KnownBuild> = self.records.iter().map(VersionRecord::known_build).collect();
        let unrecorded = self
            .archives
            .iter()
            .filter(|archive| !builds.iter().any(|build| !build.in_progress && describes_same_package(build, archive)));
        let unrecorded: Vec<KnownBuild> = unrecorded.cloned().collect();
        builds.extend(unrecorded);
        builds
    }

    pub(super) fn refresh_records(&mut self) -> Result<(), String> {
        self.records = self.registry.records()?;
        Ok(())
    }

    /// Closes the claims this machine left open when the app was closed or lost the connection.
    /// Only one build runs at a time, so any other claim of this machine is over.
    pub(super) fn settle_leftovers(&mut self, machine: &str, local: &LocalBuilds) -> Result<(), String> {
        let is_leftover = |record: &&VersionRecord| record.status == RecordStatus::Building && record.machine == machine;
        let leftovers: Vec<VersionRecord> = self.records.iter().filter(is_leftover).cloned().collect();
        if leftovers.is_empty() {
            return Ok(());
        }
        for record in leftovers {
            let was_built = local.builds.iter().any(|build| build.run_id.as_ref() == Some(&record.run_id));
            if was_built {
                self.registry.complete(&record)?;
            } else {
                self.registry.release(&record.id)?;
            }
        }
        self.refresh_records()
    }
    /// Shows the team the newest build made here while the cloud was out of reach or not linked yet.
    pub(super) fn publish_latest(
        &mut self,
        profile: &BuildProfile,
        machine: &str,
        local: &LocalBuilds,
    ) -> Result<(), String> {
        let cfg = &profile.version_config;
        let sequence = VersionSequence::new(cfg, local.with_shared(&self.known()));
        let Some(latest) = sequence.last().filter(|build| build.source == KnownBuildSource::History) else {
            return Ok(());
        };
        if self.known().iter().any(|build| build.number == latest.number) {
            return Ok(());
        }
        self.registry.create(&VersionRecord {
            id: String::new(),
            created_at: String::new(),
            status: RecordStatus::Built,
            project: project_name_of(profile),
            number: latest.number,
            label: latest.version.clone(),
            stage: latest.stage.clone().unwrap_or_default(),
            configuration: latest.configuration.clone().unwrap_or_default(),
            platform: latest.platform.clone().unwrap_or_default(),
            author: latest.author.clone(),
            branch: String::new(),
            commit: String::new(),
            machine: machine.to_string(),
            run_id: latest.run_id.clone().unwrap_or_default(),
        })?;
        self.refresh_records()
    }
}
