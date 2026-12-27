use super::shared::SharedBuilds;
use super::snapshot::{machine_id, SharedSnapshot};
use super::{LocalBuilds, VersionHistory};
use crate::build_sequences::platform_label;
use crate::cloud_storage::build_archives::project_name_of;
use crate::cloud_storage::catalog::{open_catalog, RemoteCatalog};
use crate::cloud_storage::is_cloud_upload_configured;
use crate::cloud_storage::version_registry::{RecordStatus, VersionRecord, VersionRegistry};
use crate::models::{
    BuildHistoryEntry, BuildProfile, BuildVersionPin, GlobalSettings, KnownBuild, KnownBuildSource,
    VersionChoice,
};
use crate::versioning::{consumes_version, short_sha, VersionSequence};
use chrono::{DateTime, Local};

const CLAIM_ATTEMPTS: usize = 5;

pub struct VersionRequest<'a> {
    pub run_id: &'a str,
    pub profile: &'a BuildProfile,
    pub settings: &'a GlobalSettings,
    pub choice: &'a VersionChoice,
    /// The version another build of the same click already used.
    pub pinned: Option<&'a BuildVersionPin>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum Registration {
    /// The project has no cloud folder to share its versions in.
    NotShared,
    Claimed(VersionRecord),
    /// The cloud did not answer, so the build is only registered when it finishes.
    Pending(VersionRecord),
}

/// The version of one run, held for it until it finishes.
#[derive(Debug, Clone)]
pub struct VersionReservation {
    pub version: BuildVersionPin,
    /// Builds that already have this version.
    pub existing: Vec<KnownBuild>,
    /// The highest version built before this run.
    pub previous: Option<KnownBuild>,
    registration: Registration,
}

impl VersionReservation {
    fn new(sequence: &VersionSequence, version: BuildVersionPin, registration: Registration) -> Self {
        let existing = sequence.builds_with(&version.number()).into_iter().cloned().collect();
        Self { version, existing, previous: sequence.last().cloned(), registration }
    }

    pub fn existing_package(&self, configuration: &str, platform: &str) -> Option<&KnownBuild> {
        self.existing.iter().find(|build| {
            build.configuration.as_deref() == Some(configuration) && build.platform.as_deref() == Some(platform)
        })
    }
}

/// `Shipping · Windows, de Ana`, or as much of it as the source tells.
pub fn describe_build(build: &KnownBuild) -> String {
    let package: Vec<&str> = [build.configuration.as_deref(), build.platform.as_deref().map(platform_label)]
        .into_iter()
        .flatten()
        .collect();
    let package = if package.is_empty() { "uma build".to_string() } else { package.join(" · ") };
    match build.author.trim() {
        "" => package,
        author => format!("{package}, de {author}"),
    }
}

pub(super) enum ReserveError {
    /// The choice itself cannot be built.
    Choice(String),
    Unreachable(String),
}

type Log<'a> = &'a dyn Fn(&str, &str);

impl VersionHistory {
    /// Decides the version of a run and, when the team shares a cloud folder, claims it there first,
    /// so two people building at the same time never get the same number.
    pub fn reserve(&self, request: &VersionRequest, log: Log) -> Result<VersionReservation, String> {
        let local = self.local_builds(request.profile)?;
        let cfg = &request.profile.version_config;
        if !is_cloud_upload_configured(request.profile) {
            let sequence = VersionSequence::new(cfg, local.builds.clone());
            let version = choose(&sequence, request)?;
            return Ok(VersionReservation::new(&sequence, version, Registration::NotShared));
        }

        let machine = machine_id(&self.data_dir)?;
        let claimed = open_catalog(&self.data_dir, request.profile, request.settings)
            .map_err(ReserveError::Unreachable)
            .and_then(|catalog| self.reserve_shared(catalog.as_ref(), request, &local, &machine, log));
        match claimed {
            Ok(reservation) => Ok(reservation),
            Err(ReserveError::Choice(error)) => Err(error),
            Err(ReserveError::Unreachable(error)) => {
                let snapshot = SharedSnapshot::load(&self.data_dir, request.profile);
                let basis = match &snapshot {
                    Some(snapshot) => {
                        format!("nas builds deste PC e na última consulta ao Drive, {}", moment(&snapshot.checked_at))
                    }
                    None => "só nas builds deste PC".to_string(),
                };
                log(
                    "warn",
                    &format!(
                        "O Google Drive não respondeu, então a versão se baseia {basis}. Se outra pessoa gerou uma build depois disso, o número pode se repetir. ({error})"
                    ),
                );
                let shared = snapshot.map(|snapshot| snapshot.builds).unwrap_or_default();
                let sequence = VersionSequence::new(cfg, local.with_shared(&shared));
                let version = choose(&sequence, request)?;
                let pending = Registration::Pending(draft(request, &version, &machine));
                Ok(VersionReservation::new(&sequence, version, pending))
            }
        }
    }

    pub(super) fn reserve_shared(
        &self,
        catalog: &dyn RemoteCatalog,
        request: &VersionRequest,
        local: &LocalBuilds,
        machine: &str,
        log: Log,
    ) -> Result<VersionReservation, ReserveError> {
        let mut shared = SharedBuilds::read(catalog, request.profile).map_err(ReserveError::Unreachable)?;
        shared
            .settle_leftovers(machine, local)
            .and_then(|_| shared.publish_latest(request.profile, machine, local))
            .map_err(ReserveError::Unreachable)?;
        let is_contested = request.pinned.is_none() && *request.choice == VersionChoice::Next;

        for _ in 0..CLAIM_ATTEMPTS {
            let sequence =
                VersionSequence::new(&request.profile.version_config, local.with_shared(&shared.known()));
            let version = choose(&sequence, request).map_err(ReserveError::Choice)?;
            let record = draft(request, &version, machine);
            let claimed = if is_contested {
                shared.registry.claim(&record)
            } else {
                shared.registry.create(&record).map(Some)
            };
            shared.refresh_records().map_err(ReserveError::Unreachable)?;
            if let Some(record) = claimed.map_err(ReserveError::Unreachable)? {
                let _ = SharedSnapshot::new(request.profile, shared.known())
                    .save(&self.data_dir, &request.profile.id);
                return Ok(VersionReservation::new(&sequence, version, Registration::Claimed(record)));
            }
            log("info", &format!("A versão {} acabou de ser usada por outra pessoa. Passando para a próxima.", record.label));
        }
        Err(ReserveError::Choice(
            "Outras pessoas estão gerando versões deste projeto agora. Tente de novo em instantes.".to_string(),
        ))
    }

    /// Tells the team how the run ended: its version is taken for good or free again.
    /// Returns the build of someone else that ended up with the same version, when both were offline.
    pub fn settle(
        &self,
        reservation: &VersionReservation,
        profile: &BuildProfile,
        settings: &GlobalSettings,
        entry: &BuildHistoryEntry,
    ) -> Result<Option<KnownBuild>, String> {
        let was_built = consumes_version(entry);
        let record = match &reservation.registration {
            Registration::Claimed(record) => record,
            Registration::Pending(record) if was_built => record,
            _ => return Ok(None),
        };
        let catalog = open_catalog(&self.data_dir, profile, settings)?;
        let finished = VersionRecord {
            branch: entry.git_branch.clone(),
            commit: short_sha(&entry.git_commit),
            status: if was_built { RecordStatus::Built } else { RecordStatus::Released },
            ..record.clone()
        };
        if matches!(reservation.registration, Registration::Pending(_)) {
            return self.register_late(catalog.as_ref(), profile, &finished);
        }
        let registry = VersionRegistry::new(catalog.as_ref(), "", &[], &finished.project);
        if was_built {
            registry.complete(&finished)?;
        } else {
            registry.release(&finished.id)?;
        }
        Ok(None)
    }

    /// Registers a build whose version could not be claimed and looks for someone else's under the same one.
    pub(super) fn register_late(
        &self,
        catalog: &dyn RemoteCatalog,
        profile: &BuildProfile,
        finished: &VersionRecord,
    ) -> Result<Option<KnownBuild>, String> {
        let mut shared = SharedBuilds::read(catalog, profile)?;
        let local = self.local_builds(profile)?;
        let team = local.with_shared(&shared.known());
        let sequence = VersionSequence::new(&profile.version_config, team);
        let twin = sequence
            .builds_with(&finished.number)
            .into_iter()
            .find(|build| build.source == KnownBuildSource::Cloud)
            .cloned();
        shared.registry.create(finished)?;
        Ok(twin)
    }
}

fn choose(sequence: &VersionSequence, request: &VersionRequest) -> Result<BuildVersionPin, String> {
    match request.pinned {
        Some(version) => Ok(version.clone()),
        None => sequence.resolve(request.choice),
    }
}

fn draft(request: &VersionRequest, version: &BuildVersionPin, machine: &str) -> VersionRecord {
    let profile = request.profile;
    VersionRecord {
        id: String::new(),
        created_at: String::new(),
        status: RecordStatus::Building,
        project: project_name_of(profile),
        number: version.number(),
        label: version.label(&profile.version_config),
        stage: version.pre_release.clone(),
        configuration: profile.unreal_config.configuration.as_str().to_string(),
        platform: profile.unreal_config.platform.clone(),
        author: request.settings.author_display_name.clone(),
        branch: String::new(),
        commit: String::new(),
        machine: machine.to_string(),
        run_id: request.run_id.to_string(),
    }
}

fn moment(rfc3339: &str) -> String {
    DateTime::parse_from_rfc3339(rfc3339)
        .map(|at| at.with_timezone(&Local).format("%d/%m às %H:%M").to_string())
        .unwrap_or_default()
}
