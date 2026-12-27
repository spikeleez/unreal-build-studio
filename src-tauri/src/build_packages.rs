use crate::build_sequences::platform_label;
use crate::models::{
    BuildConfiguration, BuildHistoryEntry, BuildProfile, BuildSource, CloudUploadRecord, PackageStorage,
    PackageUpload, PackagedBuild, RemoteBuildArchive, StoredBuildCopy, VersionChoice,
};
use crate::output_mgr::extract_build_zip;
use crate::path_keys::normalize_path_key;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

/// What a Steam-only run sends when no package was chosen by hand.
#[derive(Debug, Clone, Copy)]
pub struct PackageQuery<'a> {
    pub profile_id: &'a str,
    pub platform: &'a str,
    pub configuration: &'a BuildConfiguration,
    pub batch_id: Option<&'a str>,
}

impl PackageQuery<'_> {
    fn matches(&self, build: &PackagedBuild) -> bool {
        build.platform.eq_ignore_ascii_case(self.platform)
            && build.configuration.eq_ignore_ascii_case(self.configuration.as_str())
    }

    fn label(&self) -> String {
        format!("{} · {}", self.configuration.as_str(), platform_label(self.platform))
    }
}

/// Where a package was already taken.
#[derive(Debug, Clone, Default)]
pub struct PackageDeliveries {
    pub zip_path: Option<String>,
    pub copies: Vec<StoredBuildCopy>,
    pub cloud_uploads: Vec<CloudUploadRecord>,
}

/// What the run that built the package and the ones that used it later did with it.
pub fn deliveries_of(
    entry_id: &str,
    history: &[BuildHistoryEntry],
    exists: &dyn Fn(&Path) -> bool,
) -> PackageDeliveries {
    let runs = || {
        history
            .iter()
            .filter(|entry| entry.id == entry_id || entry.source_entry_id.as_deref() == Some(entry_id))
    };
    let mut known_files = HashSet::new();
    PackageDeliveries {
        zip_path: runs()
            .filter_map(|entry| entry.zip_path.clone())
            .find(|zip| exists(Path::new(zip))),
        copies: runs()
            .flat_map(|entry| entry.copies.clone())
            .filter(|copy| known_files.insert(normalize_path_key(&copy.path)))
            .collect(),
        cloud_uploads: runs()
            .flat_map(|entry| entry.cloud_uploads.clone())
            .filter(|upload| known_files.insert(upload.file_id.clone()))
            .collect(),
    }
}

/// Whether the build was asked for with a version that already had one, whose files it replaces.
pub fn replaces_older_build(entry: &BuildHistoryEntry, history: &[BuildHistoryEntry]) -> bool {
    let choice = entry
        .request
        .as_ref()
        .and_then(|request| request.overrides.version.as_ref());
    !matches!(choice, None | Some(VersionChoice::Next))
        && history.iter().any(|other| {
            other.id != entry.id
                && other.has_packaged_build()
                && other.profile_id == entry.profile_id
                && other.version == entry.version
                && other.configuration == entry.configuration
                && other.platform == entry.platform
        })
}

/// Finds where the files of a package are, skipping places a newer build already took over.
/// `reuses` are the runs that worked with the package after it was built.
fn locate_package<'a>(
    entry: &'a BuildHistoryEntry,
    reuses: &[&'a BuildHistoryEntry],
    taken: &mut HashSet<String>,
    exists: &dyn Fn(&Path) -> bool,
) -> Option<(PackageStorage, String)> {
    let later_zips = reuses.iter().filter_map(|reuse| reuse.zip_path.as_deref());
    let local = std::iter::once((PackageStorage::Folder, entry.output_path.as_str()))
        .chain(entry.zip_path.iter().map(|zip| (PackageStorage::Zip, zip.as_str())))
        .chain(later_zips.map(|zip| (PackageStorage::Zip, zip)))
        .chain(
            std::iter::once(&entry)
                .chain(reuses)
                .flat_map(|run| &run.copies)
                .map(|copy| (storage_of(&copy.path), copy.path.as_str())),
        );

    let mut found = None;
    for (storage, path) in local {
        let path = path.trim();
        if path.is_empty() {
            continue;
        }
        let is_free = taken.insert(normalize_path_key(path));
        if found.is_none() && is_free && exists(Path::new(path)) {
            found = Some((storage, path.to_string()));
        }
    }
    found.or_else(|| {
        std::iter::once(&entry)
            .chain(reuses)
            .find_map(|run| run.cloud_uploads.first())
            .map(|upload| (PackageStorage::Drive, upload.file_name.clone()))
    })
}

fn storage_of(path: &str) -> PackageStorage {
    let is_zip = Path::new(path.trim())
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("zip"));
    if is_zip { PackageStorage::Zip } else { PackageStorage::Folder }
}

fn upload_of(entry: &BuildHistoryEntry) -> Option<PackageUpload> {
    entry.steam_uploaded.then(|| PackageUpload {
        branch: entry
            .steam_target_branch
            .clone()
            .or_else(|| entry.steam_branch.clone())
            .filter(|branch| !branch.trim().is_empty()),
        live: entry.steam_live,
        steam_build_id: entry.steam_build_id.clone(),
        finished_at: entry.finished_at.clone(),
    })
}

fn package_from_entry(
    entry: &BuildHistoryEntry,
    storage: PackageStorage,
    location: String,
    uploads: Vec<PackageUpload>,
) -> PackagedBuild {
    let size_bytes = match (storage, entry.cloud_uploads.first()) {
        (PackageStorage::Drive, Some(upload)) => upload.size_bytes,
        _ => entry.output_size_bytes,
    };
    PackagedBuild {
        source: BuildSource::History { entry_id: entry.id.clone() },
        storage,
        location,
        version: entry.version.clone(),
        build_number: entry.build_number,
        configuration: entry.configuration.clone(),
        platform: entry.platform.clone(),
        git_branch: entry.git_branch.clone(),
        git_commit: entry.git_commit.clone(),
        git_commit_subject: entry.git_commit_subject.clone(),
        config_variant: entry.config_variant.clone(),
        finished_at: entry.finished_at.clone(),
        size_bytes,
        uploads,
    }
}

/// Builds of the project that can still be uploaded, newest first. `history` is newest first too.
pub fn list_packages(
    profile_id: &str,
    history: &[BuildHistoryEntry],
    exists: &dyn Fn(&Path) -> bool,
) -> Vec<PackagedBuild> {
    let mut taken = HashSet::new();
    let own: Vec<&BuildHistoryEntry> = history
        .iter()
        .filter(|entry| entry.profile_id == profile_id)
        .collect();
    let mut packages = Vec::new();
    for entry in &own {
        if !entry.has_packaged_build() {
            if entry.has_partial_build() {
                taken.insert(normalize_path_key(&entry.output_path));
            }
            continue;
        }
        let reuses: Vec<&BuildHistoryEntry> = own
            .iter()
            .copied()
            .filter(|other| other.source_entry_id.as_ref() == Some(&entry.id))
            .collect();
        let Some((storage, location)) = locate_package(entry, &reuses, &mut taken, exists) else {
            continue;
        };
        let uploads = reuses
            .iter()
            .chain(std::iter::once(entry))
            .filter_map(|other| upload_of(other))
            .collect();
        packages.push(package_from_entry(entry, storage, location, uploads));
    }
    packages
}

/// Builds in the cloud that this machine did not send there, such as the ones of a teammate.
pub fn packages_from_archives(
    archives: Vec<RemoteBuildArchive>,
    history: &[BuildHistoryEntry],
) -> Vec<PackagedBuild> {
    let sent_from_here: HashSet<&str> = history
        .iter()
        .flat_map(|entry| &entry.cloud_uploads)
        .map(|upload| upload.file_id.as_str())
        .collect();
    archives
        .into_iter()
        .filter(|archive| !sent_from_here.contains(archive.file_id.as_str()))
        .map(|archive| {
            let version = archive.version_label.unwrap_or_default();
            let build_number = archive.version.map(|version| version.build).unwrap_or_default();
            PackagedBuild {
                source: BuildSource::Drive {
                    file_id: archive.file_id,
                    file_name: archive.file_name.clone(),
                    version: version.clone(),
                    build_number,
                },
                storage: PackageStorage::Drive,
                location: archive.file_name,
                version,
                build_number,
                configuration: archive
                    .configuration
                    .map(|configuration| configuration.as_str().to_string())
                    .unwrap_or_default(),
                platform: archive.platform.unwrap_or_default(),
                git_branch: String::new(),
                git_commit: String::new(),
                git_commit_subject: String::new(),
                config_variant: None,
                finished_at: archive.modified_at,
                size_bytes: archive.size_bytes,
                uploads: Vec::new(),
            }
        })
        .collect()
}

/// Finds the package a Steam-only run uploads.
pub fn resolve_package(
    query: PackageQuery,
    source: Option<&BuildSource>,
    history: &[BuildHistoryEntry],
    exists: &dyn Fn(&Path) -> bool,
) -> Result<PackagedBuild, String> {
    let packages = || list_packages(query.profile_id, history, exists).into_iter();
    match source {
        None => packages().find(|build| query.matches(build)).ok_or_else(|| {
            format!(
                "Nenhuma build {} pronta para enviar. Gere essa build primeiro ou escolha outra.",
                query.label()
            )
        }),
        Some(BuildSource::Batch) => {
            let built_together: HashSet<&str> = history
                .iter()
                .filter(|entry| {
                    entry.batch.as_ref().is_some_and(|batch| Some(batch.id.as_str()) == query.batch_id)
                })
                .map(|entry| entry.id.as_str())
                .collect();
            packages()
                .find(|build| {
                    query.matches(build)
                        && entry_id_of(build).is_some_and(|id| built_together.contains(id))
                })
                .ok_or_else(|| {
                    format!("A build {} deste clique não foi gerada, então não há o que enviar.", query.label())
                })
        }
        Some(BuildSource::History { entry_id }) => packages()
            .find(|build| entry_id_of(build) == Some(entry_id.as_str()))
            .ok_or_else(|| match history.iter().find(|entry| &entry.id == entry_id) {
                Some(entry) => format!(
                    "Os arquivos da build {} ({}) não existem mais neste PC nem no Google Drive.",
                    entry.version, entry.configuration
                ),
                None => "A build escolhida não está mais no histórico.".to_string(),
            }),
        Some(BuildSource::Path { path }) => {
            let path = path.trim();
            if path.is_empty() || !exists(Path::new(path)) {
                return Err(format!("A build escolhida não existe: {path}"));
            }
            let key = normalize_path_key(path);
            let known = packages().find(|build| {
                build.storage != PackageStorage::Drive && normalize_path_key(&build.location) == key
            });
            Ok(known.unwrap_or_else(|| unknown_package(query, source, storage_of(path), path)))
        }
        Some(BuildSource::Drive { file_id, file_name, version, build_number }) => {
            let known = history.iter().find(|entry| {
                entry.has_packaged_build() && entry.cloud_uploads.iter().any(|upload| &upload.file_id == file_id)
            });
            let mut build = match known {
                Some(entry) => {
                    package_from_entry(entry, PackageStorage::Drive, file_name.clone(), Vec::new())
                }
                None => PackagedBuild {
                    build_number: *build_number,
                    ..unknown_package(query, source, PackageStorage::Drive, file_name)
                },
            };
            if known.is_none() && !version.trim().is_empty() {
                build.version = version.trim().to_string();
            }
            Ok(build)
        }
    }
}

/// What a run that does not compile works with.
#[derive(Debug, Clone)]
pub enum UploadContent {
    Package(Box<PackagedBuild>),
    /// Every depot takes its files from a folder fixed in the project.
    FixedFolders,
}

/// Finds what to upload for a profile that already carries the choices of the run.
pub fn resolve_upload_content(
    profile: &BuildProfile,
    source: Option<&BuildSource>,
    batch_id: Option<&str>,
    history: &[BuildHistoryEntry],
) -> Result<UploadContent, String> {
    let query = PackageQuery {
        profile_id: &profile.id,
        platform: &profile.unreal_config.platform,
        configuration: &profile.unreal_config.configuration,
        batch_id,
    };
    match resolve_package(query, source, history, &|path| path.exists()) {
        Ok(build) => Ok(UploadContent::Package(Box::new(build))),
        Err(_) if source.is_none() && profile.steam_config.has_fixed_content() => {
            Ok(UploadContent::FixedFolders)
        }
        Err(error) => Err(error),
    }
}

/// History entry that built the package, when this machine knows it.
pub fn entry_id_of(build: &PackagedBuild) -> Option<&str> {
    match &build.source {
        BuildSource::History { entry_id } => Some(entry_id),
        _ => None,
    }
}

/// A package this machine did not build is identified by its file name.
fn unknown_package(
    query: PackageQuery,
    source: Option<&BuildSource>,
    storage: PackageStorage,
    location: &str,
) -> PackagedBuild {
    let path = Path::new(location);
    let name = match storage {
        PackageStorage::Folder => path.file_name(),
        PackageStorage::Zip | PackageStorage::Drive => path.file_stem(),
    };
    PackagedBuild {
        source: source.cloned().unwrap_or(BuildSource::Batch),
        storage,
        location: location.to_string(),
        version: name.map(|name| name.to_string_lossy().to_string()).unwrap_or_default(),
        build_number: 0,
        configuration: query.configuration.as_str().to_string(),
        platform: query.platform.to_string(),
        git_branch: String::new(),
        git_commit: String::new(),
        git_commit_subject: String::new(),
        config_variant: None,
        finished_at: String::new(),
        size_bytes: 0,
        uploads: Vec::new(),
    }
}

/// Temporary folder a package was extracted to. Removed when dropped.
#[derive(Debug)]
struct StagingDir(PathBuf);

impl Drop for StagingDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// A package with its files ready on disk.
#[derive(Debug)]
pub struct PreparedPackage {
    pub dir: PathBuf,
    _staging: Option<StagingDir>,
}

/// How a package reaches the disk, reported as the stage advances.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PrepareStep {
    Downloading,
    Extracting,
}

/// Saves the archive of a package to the given path, reporting the percentage.
pub type DownloadPackage<'a> = dyn FnMut(&Path, &mut dyn FnMut(u8)) -> Result<(), String> + 'a;

pub fn package_staging_root() -> PathBuf {
    std::env::temp_dir().join("UnrealBuildStudio").join("SteamStaging")
}

/// Leaves the files of a package on disk, downloading and extracting it into `staging_dir` when needed.
pub fn prepare_package(
    build: &PackagedBuild,
    staging_dir: &Path,
    download: &mut DownloadPackage<'_>,
    on_progress: &mut dyn FnMut(PrepareStep, u8),
    is_cancelled: &dyn Fn() -> bool,
) -> Result<PreparedPackage, String> {
    if build.storage == PackageStorage::Folder {
        return Ok(PreparedPackage {
            dir: PathBuf::from(&build.location),
            _staging: None,
        });
    }

    let staging = StagingDir(staging_dir.to_path_buf());
    let _ = fs::remove_dir_all(&staging.0);
    fs::create_dir_all(&staging.0)
        .map_err(|e| format!("Erro criando {}: {e}", staging.0.display()))?;

    let archive = if build.storage == PackageStorage::Drive {
        let target = staging.0.join("build.zip");
        download(&target, &mut |percent| on_progress(PrepareStep::Downloading, percent))?;
        target
    } else {
        PathBuf::from(&build.location)
    };
    let dir = staging.0.join("build");
    extract_build_zip(
        &archive,
        &dir,
        &mut |percent| on_progress(PrepareStep::Extracting, percent),
        is_cancelled,
    )?;
    if build.storage == PackageStorage::Drive {
        let _ = fs::remove_file(&archive);
    }
    Ok(PreparedPackage {
        dir,
        _staging: Some(staging),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{
        BuildBatchInfo, BuildStatus, BuildTrigger, CloudProviderKind, CloudUploadRecord,
        EnqueueBuildRequest, PipelineActionMode, ScheduleBuildOverrides, SteamLiveStatus, UNREAL_STAGE,
    };
    use crate::output_mgr::compress_folder_to_zip;

    fn entry(id: &str, configuration: &str, folder: &str) -> BuildHistoryEntry {
        BuildHistoryEntry {
            id: id.to_string(),
            profile_id: "game".to_string(),
            profile_name: "Egg Smash".to_string(),
            project_name: "EggSmash".to_string(),
            started_at: String::new(),
            finished_at: "2026-12-27T10:00:00Z".to_string(),
            duration_secs: 1.0,
            author: String::new(),
            git_branch: "main".to_string(),
            git_commit: "abc".to_string(),
            git_commit_subject: String::new(),
            version: format!("0.1.0.{id}"),
            build_number: 1,
            engine_version: "5.4".to_string(),
            platform: "Win64".to_string(),
            configuration: configuration.to_string(),
            output_path: folder.to_string(),
            zip_path: None,
            output_size_bytes: 100,
            steam_uploaded: false,
            steam_app_id: None,
            steam_build_id: None,
            steam_branch: None,
            steam_preview: false,
            stages_executed: vec![UNREAL_STAGE.to_string()],
            status: BuildStatus::Success,
            error_message: None,
            log_file_path: String::new(),
            pinned: false,
            maps_used: Vec::new(),
            trigger: BuildTrigger::default(),
            config_variant: None,
            copies: Vec::new(),
            cloud_uploads: Vec::new(),
            batch: None,
            steam_target_branch: None,
            steam_live: None,
            source_entry_id: None,
            request: None,
        }
    }

    fn drive_upload(file_id: &str) -> CloudUploadRecord {
        CloudUploadRecord {
            provider: CloudProviderKind::GoogleDrive,
            account_label: String::new(),
            drive_name: String::new(),
            is_shared_drive: false,
            file_id: file_id.to_string(),
            file_name: format!("{file_id}.zip"),
            web_view_link: String::new(),
            size_bytes: 70,
        }
    }

    #[test]
    fn cloud_packages_leave_out_what_this_machine_sent() {
        let mut mine = entry("1", "Shipping", "D:\\Builds\\1");
        mine.cloud_uploads = vec![drive_upload("mine")];
        let archive = |file_id: &str| RemoteBuildArchive {
            file_id: file_id.to_string(),
            file_name: format!("{file_id}.zip"),
            folder_name: String::new(),
            size_bytes: 10,
            modified_at: "2026-12-26T10:00:00Z".to_string(),
            web_view_link: String::new(),
            version_label: Some("0.1.0.22.dev".to_string()),
            version: None,
            configuration: Some(BuildConfiguration::Development),
            platform: None,
        };
        let packages = packages_from_archives(vec![archive("mine"), archive("theirs")], &[mine]);
        assert_eq!(packages.len(), 1);
        assert_eq!(packages[0].location, "theirs.zip");
        assert_eq!(packages[0].version, "0.1.0.22.dev");
        assert_eq!(packages[0].configuration, "Development");
    }

    fn query<'a>(configuration: &'a BuildConfiguration, batch_id: Option<&'a str>) -> PackageQuery<'a> {
        PackageQuery { profile_id: "game", platform: "Win64", configuration, batch_id }
    }

    fn ids(packages: &[PackagedBuild]) -> Vec<&str> {
        packages.iter().filter_map(entry_id_of).collect()
    }

    #[test]
    fn only_builds_whose_files_still_exist_are_offered() {
        let mut zipped = entry("3", "Shipping", "D:\\Builds\\3");
        zipped.zip_path = Some("D:\\Builds\\3.zip".to_string());
        let mut on_drive = entry("2", "Shipping", "D:\\Builds\\2");
        on_drive.cloud_uploads.push(drive_upload("drive-2"));
        let gone = entry("1", "Shipping", "D:\\Builds\\1");
        let mut other_game = entry("0", "Shipping", "D:\\Builds\\0");
        other_game.profile_id = "other".to_string();

        let exists = |path: &Path| {
            let path = path.to_string_lossy();
            path.ends_with(".zip") || path.ends_with("\\0")
        };
        let packages = list_packages("game", &[zipped, on_drive, gone, other_game], &exists);

        assert_eq!(ids(&packages), vec!["3", "2"]);
        assert_eq!(packages[0].storage, PackageStorage::Zip);
        assert_eq!(packages[0].location, "D:\\Builds\\3.zip");
        assert_eq!(packages[1].storage, PackageStorage::Drive);
        assert_eq!(packages[1].size_bytes, 70);
    }

    #[test]
    fn a_folder_belongs_to_the_last_build_that_wrote_it() {
        let newest = entry("3", "Shipping", "D:\\Builds\\Latest");
        let older = entry("2", "Development", "d:/builds/latest/");
        assert_eq!(ids(&list_packages("game", &[newest, older.clone()], &|_| true)), vec!["3"]);

        let mut interrupted = entry("3", "Shipping", "D:\\Builds\\Latest");
        interrupted.status = BuildStatus::Failed;
        interrupted.stages_executed = vec!["FullPipeline".to_string()];
        assert!(list_packages("game", &[interrupted.clone(), older.clone()], &|_| true).is_empty());

        interrupted.stages_executed = vec!["SteamOnly".to_string()];
        assert_eq!(ids(&list_packages("game", &[interrupted, older], &|_| true)), vec!["2"]);
    }

    #[test]
    fn a_build_whose_upload_failed_can_be_sent_again() {
        let mut failed = entry("2", "Shipping", "D:\\Builds\\2");
        failed.status = BuildStatus::Failed;
        let packages = list_packages("game", &[failed], &|_| true);
        assert_eq!(ids(&packages), vec!["2"]);
    }

    #[test]
    fn deliveries_count_the_runs_that_used_the_package_later() {
        let mut built = entry("1", "Shipping", "D:\\Builds\\1");
        built.status = BuildStatus::Failed;
        built.zip_path = Some("D:\\Builds\\1.zip".to_string());
        let mut resent = entry("2", "Shipping", "D:\\Builds\\1");
        resent.stages_executed = vec!["Google Drive".to_string()];
        resent.source_entry_id = Some("1".to_string());
        resent.cloud_uploads = vec![drive_upload("drive-1")];
        let mut resent_again = resent.clone();
        resent_again.id = "3".to_string();
        let history = [resent_again, resent, built];

        let done = deliveries_of("1", &history, &|_| true);
        assert_eq!(done.zip_path.as_deref(), Some("D:\\Builds\\1.zip"));
        assert_eq!(done.cloud_uploads.len(), 1);
        assert!(done.copies.is_empty());
        assert!(deliveries_of("1", &history, &|_| false).zip_path.is_none());

        let packages = list_packages("game", &history, &|_| false);
        assert_eq!(ids(&packages), vec!["1"]);
        assert_eq!(packages[0].storage, PackageStorage::Drive);
    }

    #[test]
    fn a_failed_delivery_never_marks_the_build_as_unfinished() {
        let built = entry("1", "Shipping", "D:\\Builds\\1");
        let mut delivery = entry("2", "Shipping", "D:\\Builds\\1");
        delivery.status = BuildStatus::Failed;
        delivery.stages_executed = vec!["UnrealOnly".to_string()];
        delivery.source_entry_id = Some("1".to_string());
        assert!(!delivery.has_partial_build());
        assert_eq!(ids(&list_packages("game", &[delivery, built], &|_| true)), vec!["1"]);
    }

    #[test]
    fn only_a_version_asked_for_again_replaces_the_older_build() {
        let mut older = entry("1", "Shipping", "D:\\Builds\\1");
        older.version = "0.1.0".to_string();
        let mut built = entry("2", "Shipping", "D:\\Builds\\2");
        built.version = "0.1.0".to_string();
        let asking_for = |choice: VersionChoice| {
            let mut asked = built.clone();
            let mut request = EnqueueBuildRequest::new(
                "game",
                PipelineActionMode::FullPipeline,
                ScheduleBuildOverrides::default(),
            );
            request.overrides.version = Some(choice);
            asked.request = Some(request);
            asked
        };
        let history = [built.clone(), older];
        assert!(replaces_older_build(&asking_for(VersionChoice::Repeat), &history));
        assert!(!replaces_older_build(&asking_for(VersionChoice::Next), &history));
        assert!(!replaces_older_build(&asking_for(VersionChoice::Repeat), &history[..1]));
    }

    #[test]
    fn uploads_of_a_package_are_listed_newest_first() {
        let mut resent = entry("3", "Shipping", "D:\\Builds\\1");
        resent.stages_executed = vec!["Steam Upload".to_string()];
        resent.source_entry_id = Some("1".to_string());
        resent.steam_uploaded = true;
        resent.steam_target_branch = Some("default".to_string());
        resent.steam_live = Some(SteamLiveStatus::Manual);
        let mut built = entry("1", "Shipping", "D:\\Builds\\1");
        built.steam_uploaded = true;
        built.steam_branch = Some("beta".to_string());

        let packages = list_packages("game", &[resent, built], &|_| true);
        let branches: Vec<_> = packages[0].uploads.iter().map(|u| u.branch.as_deref()).collect();
        assert_eq!(branches, vec![Some("default"), Some("beta")]);
        assert_eq!(packages[0].uploads[0].live, Some(SteamLiveStatus::Manual));
    }

    #[test]
    fn without_a_choice_the_newest_matching_build_is_sent() {
        let history = [
            entry("3", "Development", "D:\\Builds\\3"),
            entry("2", "Shipping", "D:\\Builds\\2"),
            entry("1", "Shipping", "D:\\Builds\\1"),
        ];
        let build = resolve_package(query(&BuildConfiguration::Shipping, None), None, &history, &|_| true).unwrap();
        assert_eq!(build.version, "0.1.0.2");

        let error = resolve_package(query(&BuildConfiguration::Test, None), None, &history, &|_| true).unwrap_err();
        assert!(error.contains("Test · Windows"));
    }

    #[test]
    fn a_batch_never_sends_a_build_from_another_click() {
        let mut built = entry("2", "Shipping", "D:\\Builds\\2");
        built.batch = Some(BuildBatchInfo { id: "click".to_string(), name: String::new(), index: 1, total: 2 });
        let history = [entry("3", "Shipping", "D:\\Builds\\3"), built];
        let shipping = BuildConfiguration::Shipping;
        let resolve = |batch| {
            resolve_package(query(&shipping, batch), Some(&BuildSource::Batch), &history, &|_| true)
        };

        assert_eq!(resolve(Some("click")).unwrap().version, "0.1.0.2");
        assert!(resolve(Some("other")).is_err());
        assert!(resolve(None).is_err());
    }

    #[test]
    fn hand_picked_builds_keep_the_identity_the_history_knows() {
        let mut built = entry("2", "Shipping", "D:\\Builds\\2");
        built.cloud_uploads.push(drive_upload("drive-2"));
        let history = [built];
        let development = BuildConfiguration::Development;
        let resolve = |source: BuildSource| {
            resolve_package(query(&development, None), Some(&source), &history, &|p| !p.ends_with("missing"))
        };

        let known = resolve(BuildSource::Path { path: "d:/builds/2/".to_string() }).unwrap();
        assert_eq!((known.version.as_str(), known.configuration.as_str()), ("0.1.0.2", "Shipping"));

        let unknown = resolve(BuildSource::Path { path: "E:/Backup/EggSmash_v9.zip".to_string() }).unwrap();
        assert_eq!(unknown.version, "EggSmash_v9");
        assert_eq!(unknown.storage, PackageStorage::Zip);
        assert_eq!(unknown.configuration, "Development");

        let drive = |file_id: &str| BuildSource::Drive {
            file_id: file_id.to_string(),
            file_name: "0.2.0.zip".to_string(),
            version: "0.2.0".to_string(),
            build_number: 7,
        };
        assert_eq!(resolve(drive("drive-2")).unwrap().version, "0.1.0.2");
        let teammate = resolve(drive("teammate")).unwrap();
        assert_eq!((teammate.version.as_str(), teammate.build_number), ("0.2.0", 7));

        assert!(resolve(BuildSource::Path { path: "E:/missing".to_string() }).is_err());
        assert!(resolve(BuildSource::History { entry_id: "9".to_string() }).unwrap_err().contains("histórico"));
    }

    #[test]
    fn archives_are_extracted_to_a_temporary_folder() {
        let root = std::env::temp_dir().join(format!("ubs_package_{}", uuid::Uuid::new_v4()));
        let source = root.join("EggSmash_Shipping");
        fs::create_dir_all(source.join("Windows").join("Engine")).unwrap();
        fs::write(source.join("Windows").join("EggSmash.exe"), b"exe").unwrap();
        let archive = root.join("EggSmash_Shipping.zip");
        compress_folder_to_zip(&source, &archive, |_, _| {}).unwrap();

        let staging = root.join("staging");
        let mut package = unknown_package(
            query(&BuildConfiguration::Shipping, None),
            None,
            PackageStorage::Zip,
            &archive.to_string_lossy(),
        );
        let mut steps = Vec::new();
        let prepared = prepare_package(
            &package,
            &staging,
            &mut |_, _| panic!("a local archive is not downloaded"),
            &mut |step, percent| steps.push((step, percent)),
            &|| false,
        )
        .unwrap();
        assert_eq!(fs::read(prepared.dir.join("Windows").join("EggSmash.exe")).unwrap(), b"exe");
        assert_eq!(steps.last(), Some(&(PrepareStep::Extracting, 100)));
        drop(prepared);
        assert!(!staging.exists());

        let cancelled = prepare_package(&package, &staging, &mut |_, _| Ok(()), &mut |_, _| {}, &|| true);
        assert!(cancelled.unwrap_err().contains("cancelada"));
        assert!(!staging.exists());

        package.storage = PackageStorage::Drive;
        let downloaded = prepare_package(
            &package,
            &staging,
            &mut |target, _| fs::copy(&archive, target).map(|_| ()).map_err(|e| e.to_string()),
            &mut |_, _| {},
            &|| false,
        )
        .unwrap();
        assert!(downloaded.dir.join("Windows").join("EggSmash.exe").is_file());
        drop(downloaded);
        let _ = fs::remove_dir_all(&root);
    }
}
