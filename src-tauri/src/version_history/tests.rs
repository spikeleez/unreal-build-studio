use super::reservation::ReserveError;
use super::*;
use crate::cloud_storage::catalog::{RemoteCatalog, RemoteEntry};
use crate::cloud_storage::version_registry::tests::{draft, registry, FakeCatalog};
use crate::cloud_storage::version_registry::{RecordStatus, VersionRecord, REGISTRY_FOLDER};
use crate::models::{BuildHistoryEntry, BuildStatus, CloudUploadTarget, OutputDestinationMode, UNREAL_STAGE};
use crate::storage::{append_history_entry, create_blank_profile, default_global_settings};
use crate::versioning::tests::history_entry;
use std::cell::Cell;
use std::collections::BTreeMap;
use std::fs;
use uuid::Uuid;

/// One PC of the team, with its own data folder and its own idea of the project's version.
struct Teammate {
    history: VersionHistory,
    machine: String,
    profile: BuildProfile,
    settings: GlobalSettings,
}

impl Teammate {
    fn new(name: &str, planned_build: u32) -> Self {
        let data_dir = std::env::temp_dir().join(format!("ubs_versions_{}", Uuid::new_v4()));
        fs::create_dir_all(&data_dir).unwrap();
        let mut profile = create_blank_profile("Egg Smash", "D:\\Builds");
        profile.uproject_path = "EggSmash.uproject".to_string();
        let version = &mut profile.version_config;
        (version.major, version.minor, version.patch, version.build_number) = (0, 1, 0, planned_build);
        version.version_template = "{major}.{minor}.{patch}.{build}".to_string();
        version.pre_release = "dev".to_string();
        profile.output_config.cloud_target = CloudUploadTarget {
            mode: OutputDestinationMode::GoogleDrive,
            folder_id: "root".to_string(),
            ..Default::default()
        };
        let mut settings = default_global_settings();
        settings.author_display_name = name.to_string();
        Self { history: VersionHistory::new(data_dir), machine: name.to_string(), profile, settings }
    }

    fn reserve(&self, catalog: &dyn RemoteCatalog, run_id: &str, choice: VersionChoice) -> VersionReservation {
        let request = VersionRequest {
            run_id,
            profile: &self.profile,
            settings: &self.settings,
            choice: &choice,
            pinned: None,
        };
        let local = self.history.local_builds(&self.profile).unwrap();
        match self.history.reserve_shared(catalog, &request, &local, &self.machine, &|_, _| {}) {
            Ok(reservation) => reservation,
            Err(ReserveError::Choice(error) | ReserveError::Unreachable(error)) => panic!("{error}"),
        }
    }

    fn label(&self, reservation: &VersionReservation) -> String {
        reservation.version.label(&self.profile.version_config)
    }

    fn finish(&self, run_id: &str, version: &str, build_number: u32, has_build: bool) {
        let status = if has_build { BuildStatus::Success } else { BuildStatus::Failed };
        let stage = if has_build { UNREAL_STAGE } else { "Git Sync" };
        let entry = BuildHistoryEntry {
            id: run_id.to_string(),
            author: self.settings.author_display_name.clone(),
            stages_executed: vec![stage.to_string()],
            ..history_entry(&self.profile.id, build_number, version, status)
        };
        append_history_entry(&self.history.data_dir, entry, 50).unwrap();
    }
}

impl Drop for Teammate {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.history.data_dir);
    }
}

fn statuses(catalog: &FakeCatalog) -> Vec<(String, String)> {
    let folder = catalog
        .children(&["root".to_string()])
        .unwrap()
        .into_iter()
        .find(|entry| entry.name == REGISTRY_FOLDER)
        .unwrap();
    catalog
        .children(&[folder.id])
        .unwrap()
        .into_iter()
        .map(|record| (record.properties["label"].clone(), record.properties["status"].clone()))
        .collect()
}

#[test]
fn an_outdated_teammate_continues_from_the_newest_build_of_the_team() {
    let catalog = FakeCatalog::default();
    let (ana, bruno) = (Teammate::new("Ana", 22), Teammate::new("Bruno", 9));

    let first = ana.reserve(&catalog, "run-a", VersionChoice::Next);
    let second = bruno.reserve(&catalog, "run-b", VersionChoice::Next);
    assert_eq!(ana.label(&first), "0.1.0.22-dev");
    assert_eq!(bruno.label(&second), "0.1.0.23-dev");
    assert!(second.previous.is_none(), "a build still running is not the last one");
}

/// Lets another person claim right after this one read the folder.
struct RacingCatalog<'a> {
    inner: &'a FakeCatalog,
    rival: VersionRecord,
    reads_before_rival: Cell<usize>,
}

impl RemoteCatalog for RacingCatalog<'_> {
    fn children(&self, parent_ids: &[String]) -> Result<Vec<RemoteEntry>, String> {
        let entries = self.inner.children(parent_ids);
        let left = self.reads_before_rival.get();
        self.reads_before_rival.set(left.saturating_sub(1));
        if left == 1 {
            registry(self.inner, "EggSmash").create(&self.rival).unwrap();
        }
        entries
    }

    fn create_folder(&self, parent_id: &str, name: &str) -> Result<RemoteEntry, String> {
        self.inner.create_folder(parent_id, name)
    }

    fn create_record(
        &self,
        parent_id: &str,
        name: &str,
        properties: &BTreeMap<String, String>,
    ) -> Result<RemoteEntry, String> {
        self.inner.create_record(parent_id, name, properties)
    }

    fn update_record(&self, id: &str, properties: &BTreeMap<String, String>) -> Result<(), String> {
        self.inner.update_record(id, properties)
    }

    fn trash(&self, id: &str) -> Result<(), String> {
        self.inner.trash(id)
    }
}

#[test]
fn two_people_starting_together_get_different_versions() {
    let inner = FakeCatalog::default();
    registry(&inner, "EggSmash").create(&draft(21, "pc-c")).unwrap();
    let ana = Teammate::new("Ana", 1);
    let catalog = RacingCatalog { inner: &inner, rival: draft(22, "pc-b"), reads_before_rival: Cell::new(2) };

    let reservation = ana.reserve(&catalog, "run-a", VersionChoice::Next);
    assert_eq!(ana.label(&reservation), "0.1.0.23-dev");
}

#[test]
fn a_failed_build_gives_its_version_back() {
    let catalog = FakeCatalog::default();
    let ana = Teammate::new("Ana", 5);
    let first = ana.reserve(&catalog, "run-1", VersionChoice::Next);
    ana.finish("run-1", &ana.label(&first), 5, false);

    let bruno = Teammate::new("Bruno", 1);
    let meanwhile = bruno.reserve(&catalog, "run-b", VersionChoice::Next);
    assert_eq!(bruno.label(&meanwhile), "0.1.0.6-dev", "the claim holds until its machine closes it");
    bruno.finish("run-b", &bruno.label(&meanwhile), 6, false);

    ana.reserve(&catalog, "run-2", VersionChoice::Next);
    let after = Teammate::new("Carla", 1).reserve(&catalog, "run-c", VersionChoice::Next);
    assert_eq!(after.version.build_number, 8);
}

#[test]
fn claims_left_open_are_closed_by_the_next_build_of_the_same_machine() {
    let catalog = FakeCatalog::default();
    let ana = Teammate::new("Ana", 5);
    let built = ana.reserve(&catalog, "run-1", VersionChoice::Next);
    ana.finish("run-1", &ana.label(&built), 5, true);
    ana.reserve(&catalog, "run-2", VersionChoice::Next);

    let next = ana.reserve(&catalog, "run-3", VersionChoice::Next);
    assert_eq!(ana.label(&next), "0.1.0.6-dev");
    assert_eq!(next.previous.as_ref().map(|build| build.version.as_str()), Some("0.1.0.5-dev"));
    let mut recorded = statuses(&catalog);
    recorded.sort();
    assert_eq!(
        recorded,
        [("0.1.0.5-dev".to_string(), "built".to_string()), ("0.1.0.6-dev".to_string(), "building".to_string())]
    );
}

#[test]
fn builds_made_before_the_folder_was_shared_reach_the_team() {
    let catalog = FakeCatalog::default();
    let ana = Teammate::new("Ana", 1);
    ana.finish("old", "0.1.0.40-dev", 40, true);
    let repeated = ana.reserve(&catalog, "run-1", VersionChoice::Repeat);
    assert_eq!(ana.label(&repeated), "0.1.0.40-dev");
    assert!(statuses(&catalog).contains(&("0.1.0.40-dev".to_string(), "built".to_string())));

    let next = Teammate::new("Bruno", 1).reserve(&catalog, "run-b", VersionChoice::Next);
    assert_eq!(next.version.build_number, 41);
}

#[test]
fn the_same_version_again_tells_which_packages_exist() {
    let catalog = FakeCatalog::default();
    let mut other = draft(22, "pc-b");
    other.status = RecordStatus::Built;
    registry(&catalog, "EggSmash").create(&other).unwrap();

    let mut ana = Teammate::new("Ana", 1);
    let exact = VersionChoice::Exact { version: other.label.clone() };
    let again = ana.reserve(&catalog, "run-1", exact.clone());
    assert_eq!(again.version.build_number, 22);
    assert!(again.existing_package(&other.configuration, &other.platform).is_some());
    assert!(again.existing_package("Test", &other.platform).is_none());

    ana.profile.version_config.pre_release = "rc".to_string();
    let same_stage = ana.reserve(&catalog, "run-2", VersionChoice::Repeat);
    assert_eq!(ana.label(&same_stage), "0.1.0.22-dev");
}

#[test]
fn a_build_made_offline_finds_its_twin_when_the_cloud_is_back() {
    let catalog = FakeCatalog::default();
    let ana = Teammate::new("Ana", 1);
    ana.finish("run-1", "0.1.0.7-dev", 7, true);
    let finished = VersionRecord { status: RecordStatus::Built, run_id: "run-1".to_string(), ..draft(7, "Ana") };

    assert_eq!(ana.history.register_late(&catalog, &ana.profile, &finished).unwrap(), None);

    let bruno = Teammate::new("Bruno", 1);
    bruno.finish("run-b", "0.1.0.7-dev", 7, true);
    let twin = VersionRecord { run_id: "run-b".to_string(), ..finished };
    let found = bruno.history.register_late(&catalog, &bruno.profile, &twin).unwrap().unwrap();
    assert_eq!(found.run_id.as_deref(), Some("run-1"));
}

#[test]
fn without_the_cloud_the_last_visit_still_counts() {
    let ana = Teammate::new("Ana", 3);
    let mut seen = draft(30, "pc-b");
    seen.status = RecordStatus::Built;
    SharedSnapshot::new(&ana.profile, vec![seen.known_build()]).save(&ana.history.data_dir, &ana.profile.id).unwrap();

    let messages = std::cell::RefCell::new(Vec::new());
    let request = VersionRequest {
        run_id: "run-1",
        profile: &ana.profile,
        settings: &ana.settings,
        choice: &VersionChoice::Next,
        pinned: None,
    };
    let reservation =
        ana.history.reserve(&request, &|level, message| messages.borrow_mut().push(format!("{level}: {message}"))).unwrap();
    assert_eq!(ana.label(&reservation), "0.1.0.31-dev");
    assert!(messages.borrow()[0].starts_with("warn: O Google Drive não respondeu"));

    let outlook = ana.history.outlook(&ana.profile, &ana.settings, true).unwrap();
    assert_eq!(outlook.shared.state, SharedVersionsState::Offline);
    assert_eq!(outlook.next, "0.1.0.31-dev");
    assert_eq!(outlook.last.unwrap().author, seen.author);

    let mut moved = ana.profile.clone();
    moved.output_config.cloud_target.folder_id = "other".to_string();
    assert_eq!(ana.history.outlook(&moved, &ana.settings, false).unwrap().next, "0.1.0.3-dev");
    moved.output_config.cloud_target.mode = OutputDestinationMode::Manual;
    let unlinked = ana.history.outlook(&moved, &ana.settings, true).unwrap();
    assert_eq!(unlinked.shared, SharedVersionsStatus::default());
}
