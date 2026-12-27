use super::catalog::{RemoteCatalog, RemoteEntry};
use crate::models::{KnownBuild, KnownBuildSource};
use crate::versioning::VersionNumber;
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use std::collections::BTreeMap;
use std::time::Duration;

pub const REGISTRY_FOLDER: &str = "_UnrealBuildStudio";
/// Google Drive's limit for a property, key and value together, in UTF-8 bytes.
const MAX_PROPERTY_BYTES: usize = 124;
/// A build that never reported back stops holding its version after this long.
const CLAIM_LIFETIME_HOURS: i64 = 12;
/// Gives a claim made at the same moment on another machine time to show up in the listing.
const SETTLE_DELAY: Duration = Duration::from_millis(1200);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RecordStatus {
    Building,
    Built,
    /// Kept only where the account cannot remove files, as in some shared drives.
    Released,
}

impl RecordStatus {
    fn as_str(self) -> &'static str {
        match self {
            RecordStatus::Building => "building",
            RecordStatus::Built => "built",
            RecordStatus::Released => "released",
        }
    }

    fn parse(raw: &str) -> Self {
        match raw {
            "building" => RecordStatus::Building,
            "built" => RecordStatus::Built,
            _ => RecordStatus::Released,
        }
    }
}

/// One build of the shared history kept next to the builds in the cloud.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VersionRecord {
    pub id: String,
    pub created_at: String,
    pub status: RecordStatus,
    pub project: String,
    pub number: VersionNumber,
    pub label: String,
    pub stage: String,
    pub configuration: String,
    pub platform: String,
    pub author: String,
    pub branch: String,
    pub commit: String,
    pub machine: String,
    pub run_id: String,
}

impl VersionRecord {
    fn file_name(&self) -> String {
        format!("{} {} {} {}", self.project, self.label, self.configuration, self.platform)
    }

    fn properties(&self) -> BTreeMap<String, String> {
        [
            ("status", self.status.as_str()),
            ("project", &self.project),
            ("label", &self.label),
            ("stage", &self.stage),
            ("major", &self.number.major.to_string()),
            ("minor", &self.number.minor.to_string()),
            ("patch", &self.number.patch.to_string()),
            ("build", &self.number.build.to_string()),
            ("configuration", &self.configuration),
            ("platform", &self.platform),
            ("author", &self.author),
            ("branch", &self.branch),
            ("commit", &self.commit),
            ("machine", &self.machine),
            ("runId", &self.run_id),
        ]
        .into_iter()
        .map(|(key, value)| (key.to_string(), fit_property(key, value)))
        .collect()
    }

    fn from_entry(entry: &RemoteEntry) -> Option<Self> {
        let text = |key: &str| entry.properties.get(key).cloned().unwrap_or_default();
        let part = |key: &str| entry.properties.get(key).and_then(|raw| raw.parse::<u32>().ok());
        Some(Self {
            number: VersionNumber {
                major: part("major")?,
                minor: part("minor")?,
                patch: part("patch")?,
                build: part("build")?,
            },
            id: entry.id.clone(),
            created_at: entry.created_at.clone(),
            status: RecordStatus::parse(&text("status")),
            project: text("project"),
            label: text("label"),
            stage: text("stage"),
            configuration: text("configuration"),
            platform: text("platform"),
            author: text("author"),
            branch: text("branch"),
            commit: text("commit"),
            machine: text("machine"),
            run_id: text("runId"),
        })
    }

    fn holds_version(&self, now: DateTime<Utc>) -> bool {
        match self.status {
            RecordStatus::Built => true,
            RecordStatus::Released => false,
            RecordStatus::Building => DateTime::parse_from_rfc3339(&self.created_at)
                .map(|created| now - created.with_timezone(&Utc) < ChronoDuration::hours(CLAIM_LIFETIME_HOURS))
                .unwrap_or(false),
        }
    }

    fn precedes(&self, other: &Self) -> bool {
        (&self.created_at, &self.id) < (&other.created_at, &other.id)
    }

    pub fn known_build(&self) -> KnownBuild {
        let some_text = |text: &String| (!text.is_empty()).then(|| text.clone());
        KnownBuild {
            number: self.number,
            version: self.label.clone(),
            stage: Some(self.stage.clone()),
            configuration: some_text(&self.configuration),
            platform: some_text(&self.platform),
            source: KnownBuildSource::Cloud,
            in_progress: self.status == RecordStatus::Building,
            author: self.author.clone(),
            built_at: self.created_at.clone(),
            run_id: some_text(&self.run_id),
        }
    }
}

fn fit_property(key: &str, value: &str) -> String {
    let available = MAX_PROPERTY_BYTES - key.len();
    let mut end = value.len().min(available);
    while !value.is_char_boundary(end) {
        end -= 1;
    }
    value[..end].to_string()
}

fn registry_folder_in(entries: &[RemoteEntry]) -> Option<String> {
    entries
        .iter()
        .filter(|entry| entry.is_folder && entry.name == REGISTRY_FOLDER)
        .min_by(|a, b| (&a.created_at, &a.id).cmp(&(&b.created_at, &b.id)))
        .map(|entry| entry.id.clone())
}

/// The shared history of a project, in a folder of its own next to the builds.
pub struct VersionRegistry<'a> {
    catalog: &'a dyn RemoteCatalog,
    upload_root: String,
    folder_id: Option<String>,
    project: String,
    settle_delay: Duration,
}

impl<'a> VersionRegistry<'a> {
    /// `top_entries` are the children of the upload folder, already listed by whoever scans the builds.
    pub fn new(
        catalog: &'a dyn RemoteCatalog,
        upload_root: &str,
        top_entries: &[RemoteEntry],
        project: &str,
    ) -> Self {
        Self {
            catalog,
            upload_root: upload_root.to_string(),
            folder_id: registry_folder_in(top_entries),
            project: project.to_string(),
            settle_delay: SETTLE_DELAY,
        }
    }

    /// Records that hold a version now: finished builds and the ones still running somewhere.
    pub fn records(&self) -> Result<Vec<VersionRecord>, String> {
        let Some(folder_id) = &self.folder_id else {
            return Ok(Vec::new());
        };
        let now = Utc::now();
        Ok(self
            .catalog
            .children(std::slice::from_ref(folder_id))?
            .iter()
            .filter_map(VersionRecord::from_entry)
            .filter(|record| record.project.eq_ignore_ascii_case(&self.project) && record.holds_version(now))
            .collect())
    }

    pub fn create(&mut self, draft: &VersionRecord) -> Result<VersionRecord, String> {
        let folder_id = match &self.folder_id {
            Some(id) => id.clone(),
            None => {
                let created = self.catalog.create_folder(&self.upload_root, REGISTRY_FOLDER)?.id;
                // Two machines may create it at once, and both have to end up in the same one.
                let siblings = self.catalog.children(std::slice::from_ref(&self.upload_root))?;
                let id = registry_folder_in(&siblings).unwrap_or(created);
                self.folder_id = Some(id.clone());
                id
            }
        };
        let entry = self.catalog.create_record(&folder_id, &draft.file_name(), &draft.properties())?;
        Ok(VersionRecord { id: entry.id, created_at: entry.created_at, ..draft.clone() })
    }

    /// Writes the claim down and tells whether it holds: whoever claimed a version first keeps it.
    pub fn claim(&mut self, draft: &VersionRecord) -> Result<Option<VersionRecord>, String> {
        let mine = self.create(draft)?;
        std::thread::sleep(self.settle_delay);
        let taken = self.records()?.iter().any(|other| {
            other.id != mine.id
                && (other.number == mine.number || other.label == mine.label)
                && other.precedes(&mine)
        });
        if taken {
            self.release(&mine.id)?;
            return Ok(None);
        }
        Ok(Some(mine))
    }

    pub fn complete(&self, record: &VersionRecord) -> Result<(), String> {
        let built = VersionRecord { status: RecordStatus::Built, ..record.clone() };
        self.catalog.update_record(&record.id, &built.properties())
    }

    pub fn release(&self, record_id: &str) -> Result<(), String> {
        let released = BTreeMap::from([("status".to_string(), RecordStatus::Released.as_str().to_string())]);
        self.catalog.update_record(record_id, &released)?;
        // Contributors of a shared drive may not remove files; a released record already holds nothing.
        let _ = self.catalog.trash(record_id);
        Ok(())
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};

    /// A drive in memory, with a clock that ticks on every creation.
    #[derive(Default)]
    pub(crate) struct FakeCatalog {
        entries: RefCell<Vec<RemoteEntry>>,
        clock: Cell<i64>,
        pub(crate) refuses_trash: bool,
    }

    impl FakeCatalog {
        pub(crate) fn add(&self, parent_id: &str, name: &str, is_folder: bool) -> RemoteEntry {
            self.insert(parent_id, name, is_folder, BTreeMap::new())
        }

        fn insert(
            &self,
            parent_id: &str,
            name: &str,
            is_folder: bool,
            properties: BTreeMap<String, String>,
        ) -> RemoteEntry {
            let tick = self.clock.get() + 1;
            self.clock.set(tick);
            let moment = (Utc::now() + ChronoDuration::milliseconds(tick)).to_rfc3339();
            let entry = RemoteEntry {
                id: format!("id-{tick}"),
                name: name.to_string(),
                parent_id: parent_id.to_string(),
                is_folder,
                size_bytes: 10,
                created_at: moment.clone(),
                modified_at: moment,
                web_view_link: String::new(),
                properties,
            };
            self.entries.borrow_mut().push(entry.clone());
            entry
        }

        pub(crate) fn age(&self, id: &str, hours: i64) {
            let mut entries = self.entries.borrow_mut();
            let entry = entries.iter_mut().find(|entry| entry.id == id).unwrap();
            entry.created_at = (Utc::now() - ChronoDuration::hours(hours)).to_rfc3339();
        }
    }

    impl RemoteCatalog for FakeCatalog {
        fn children(&self, parent_ids: &[String]) -> Result<Vec<RemoteEntry>, String> {
            Ok(self.entries.borrow().iter().filter(|entry| parent_ids.contains(&entry.parent_id)).cloned().collect())
        }

        fn create_folder(&self, parent_id: &str, name: &str) -> Result<RemoteEntry, String> {
            Ok(self.insert(parent_id, name, true, BTreeMap::new()))
        }

        fn create_record(
            &self,
            parent_id: &str,
            name: &str,
            properties: &BTreeMap<String, String>,
        ) -> Result<RemoteEntry, String> {
            Ok(self.insert(parent_id, name, false, properties.clone()))
        }

        fn update_record(&self, id: &str, properties: &BTreeMap<String, String>) -> Result<(), String> {
            let mut entries = self.entries.borrow_mut();
            let entry = entries.iter_mut().find(|entry| entry.id == id).ok_or("HTTP 404")?;
            entry.properties.extend(properties.clone());
            Ok(())
        }

        fn trash(&self, id: &str) -> Result<(), String> {
            if self.refuses_trash {
                return Err("HTTP 403".to_string());
            }
            self.entries.borrow_mut().retain(|entry| entry.id != id);
            Ok(())
        }
    }

    pub(crate) fn registry<'a>(catalog: &'a FakeCatalog, project: &str) -> VersionRegistry<'a> {
        let top_entries = catalog.children(&["root".to_string()]).unwrap();
        VersionRegistry {
            settle_delay: Duration::ZERO,
            ..VersionRegistry::new(catalog, "root", &top_entries, project)
        }
    }

    pub(crate) fn draft(build: u32, machine: &str) -> VersionRecord {
        VersionRecord {
            id: String::new(),
            created_at: String::new(),
            status: RecordStatus::Building,
            project: "EggSmash".to_string(),
            number: VersionNumber { major: 0, minor: 1, patch: 0, build },
            label: format!("0.1.0.{build}-dev"),
            stage: "dev".to_string(),
            configuration: "Shipping".to_string(),
            platform: "Win64".to_string(),
            author: "Lucas".to_string(),
            branch: "develop".to_string(),
            commit: "abc1234".to_string(),
            machine: machine.to_string(),
            run_id: format!("run-{machine}-{build}"),
        }
    }

    #[test]
    fn records_survive_the_trip_through_the_drive() {
        let catalog = FakeCatalog::default();
        let mut mine = registry(&catalog, "EggSmash");
        let created = mine.create(&draft(23, "pc-a")).unwrap();

        let seen_by_teammate = registry(&catalog, "eggsmash").records().unwrap();
        assert_eq!(seen_by_teammate, vec![created]);
        assert!(registry(&catalog, "OtherGame").records().unwrap().is_empty());
        let known = seen_by_teammate[0].known_build();
        assert_eq!((known.version.as_str(), known.in_progress), ("0.1.0.23-dev", true));
    }

    #[test]
    fn the_first_claim_of_a_version_wins() {
        let catalog = FakeCatalog::default();
        let mut mine = registry(&catalog, "EggSmash");
        let mut theirs = registry(&catalog, "EggSmash");
        // Both read an empty history, so both want 23.
        assert!(mine.claim(&draft(23, "pc-a")).unwrap().is_some());
        assert_eq!(theirs.claim(&draft(23, "pc-b")).unwrap(), None);
        assert!(theirs.claim(&draft(24, "pc-b")).unwrap().is_some());

        let versions: Vec<u32> = mine.records().unwrap().iter().map(|record| record.number.build).collect();
        assert_eq!(versions, [23, 24]);
    }

    #[test]
    fn released_and_forgotten_claims_free_the_version() {
        let catalog = FakeCatalog { refuses_trash: true, ..FakeCatalog::default() };
        let mut registry = registry(&catalog, "EggSmash");
        let failed = registry.create(&draft(23, "pc-a")).unwrap();
        registry.release(&failed.id).unwrap();
        let crashed = registry.create(&draft(24, "pc-a")).unwrap();
        catalog.age(&crashed.id, CLAIM_LIFETIME_HOURS + 1);
        assert!(registry.records().unwrap().is_empty());

        registry.complete(&crashed).unwrap();
        let kept = registry.records().unwrap();
        assert_eq!((kept.len(), kept[0].status), (1, RecordStatus::Built));
    }

    #[test]
    fn long_values_fit_the_property_limit_without_breaking_characters() {
        let branch = "feature/".to_string() + &"ç".repeat(100);
        let fitted = fit_property("branch", &branch);
        assert!("branch".len() + fitted.len() <= MAX_PROPERTY_BYTES);
        assert!(branch.starts_with(&fitted) && fitted.len() > 100);
    }
}
