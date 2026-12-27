use super::catalog::{open_catalog, upload_root_id, uploads_to_drive_root, RemoteCatalog, RemoteEntry};
use super::version_registry::REGISTRY_FOLDER;
use crate::models::{
    BuildConfiguration, BuildProfile, GlobalSettings, KnownBuild, KnownBuildSource, RemoteBuildArchive,
    VersionConfig,
};
use crate::versioning::{version_label, VersionFormat, VersionNumber};
use std::collections::HashMap;
use std::path::Path;

const MAX_DEPTH: usize = 6;
const MAX_FOLDERS: usize = 400;
const ARCHIVE_EXTENSION: &str = ".zip";

const CONFIGURATIONS: [BuildConfiguration; 4] = [
    BuildConfiguration::Shipping,
    BuildConfiguration::Development,
    BuildConfiguration::DebugGame,
    BuildConfiguration::Test,
];
/// Names the output patterns may give a platform, with the one Unreal uses.
const PLATFORM_NAMES: &[(&str, &str)] = &[
    ("Win64", "Win64"),
    ("PC", "Win64"),
    ("Windows", "Win64"),
    ("LinuxArm64", "LinuxArm64"),
    ("Linux", "Linux"),
    ("Mac", "Mac"),
    ("macOS", "Mac"),
    ("Android", "Android"),
];

/// What the names of a project's builds say about them.
struct ArchiveNaming {
    version: VersionConfig,
    format: VersionFormat,
    /// Set when the output patterns write the project's name, so other games in the same folder are told apart.
    project_marker: Option<String>,
    project_name: String,
}

impl ArchiveNaming {
    fn for_profile(profile: &BuildProfile) -> Self {
        let output = &profile.output_config;
        let organization = if output.organize_builds { output.organization_pattern.as_str() } else { "" };
        let writes_project = [organization, &output.folder_name_pattern, &output.zip_name_pattern]
            .iter()
            .any(|pattern| {
                let pattern = pattern.to_ascii_lowercase();
                pattern.contains("{projectname}") || pattern.contains("{project}")
            });
        let project_name = project_name_of(profile);
        Self {
            version: profile.version_config.clone(),
            format: VersionFormat::from_template(&profile.version_config.version_template),
            project_marker: writes_project.then(|| project_name.to_lowercase()),
            project_name: project_name.to_lowercase(),
        }
    }

    fn belongs_to_project(&self, names: &[&str]) -> bool {
        self.project_marker
            .as_ref()
            .is_none_or(|project| names.iter().any(|name| name.to_lowercase().contains(project)))
    }

    /// The version closest to the build: its file name first, then the folders around it.
    fn version_in(&self, names: &[&str]) -> Option<(VersionNumber, String)> {
        let found = names.iter().rev().find_map(|name| self.format.find(name))?;
        let stage = self.version.pre_release.trim();
        let after_number = found.rest.trim_start_matches(['-', '_', '.', '+', ' ']);
        let has_stage = after_number.get(..stage.len()).is_some_and(|text| text.eq_ignore_ascii_case(stage));
        let pre_release = if has_stage { stage.to_string() } else { String::new() };
        let label = version_label(&VersionConfig { pre_release, ..self.version.clone() }, &found.number);
        Some((found.number, label))
    }

    fn archive(&self, file: &RemoteEntry, folders: &[&str]) -> Option<RemoteBuildArchive> {
        let stem = strip_archive_extension(&file.name)?;
        let names: Vec<&str> = folders.iter().copied().chain([stem]).collect();
        if !self.belongs_to_project(&names) {
            return None;
        }
        let version = self.version_in(&names);
        Some(RemoteBuildArchive {
            file_id: file.id.clone(),
            file_name: file.name.clone(),
            folder_name: folders.last().map(|name| name.to_string()).unwrap_or_default(),
            size_bytes: file.size_bytes,
            modified_at: file.modified_at.clone(),
            web_view_link: file.web_view_link.clone(),
            version: version.as_ref().map(|(number, _)| *number),
            version_label: version.map(|(_, label)| label),
            configuration: configuration_in(&names),
            platform: platform_in(&names),
        })
    }
}

fn strip_archive_extension(name: &str) -> Option<&str> {
    let stem_len = name.len().checked_sub(ARCHIVE_EXTENSION.len())?;
    let extension = name.get(stem_len..)?;
    extension.eq_ignore_ascii_case(ARCHIVE_EXTENSION).then(|| &name[..stem_len])
}

fn words(name: &str) -> impl Iterator<Item = &str> {
    name.split(|c: char| !c.is_ascii_alphanumeric()).filter(|word| !word.is_empty())
}

fn configuration_in(names: &[&str]) -> Option<BuildConfiguration> {
    names.iter().rev().flat_map(|name| words(name)).find_map(|word| {
        CONFIGURATIONS.iter().find(|configuration| configuration.as_str() == word).cloned()
    })
}

fn platform_in(names: &[&str]) -> Option<String> {
    names.iter().rev().flat_map(|name| words(name)).find_map(|word| {
        PLATFORM_NAMES
            .iter()
            .find(|(written, _)| *written == word)
            .map(|(_, platform)| platform.to_string())
    })
}

pub fn project_name_of(profile: &BuildProfile) -> String {
    Path::new(profile.uproject_path.trim())
        .file_stem()
        .and_then(|stem| stem.to_str())
        .filter(|stem| !stem.is_empty())
        .unwrap_or(&profile.name)
        .to_string()
}

struct VersionedFolder {
    number: VersionNumber,
    label: String,
    modified_at: String,
}

/// Everything below the upload folder that looks like a build of the project, newest first.
#[derive(Default)]
pub struct ArchiveScan {
    pub archives: Vec<RemoteBuildArchive>,
    /// Direct children of the upload folder.
    pub top_entries: Vec<RemoteEntry>,
    folders: Vec<VersionedFolder>,
}

impl ArchiveScan {
    pub fn known_builds(&self) -> Vec<KnownBuild> {
        let archived = self.archives.iter().filter_map(|archive| {
            Some(KnownBuild {
                number: archive.version?,
                version: archive.version_label.clone()?,
                stage: None,
                configuration: archive.configuration.as_ref().map(|c| c.as_str().to_string()),
                platform: archive.platform.clone(),
                source: KnownBuildSource::Cloud,
                in_progress: false,
                author: String::new(),
                built_at: archive.modified_at.clone(),
                run_id: None,
            })
        });
        // A folder named after a version took it, even when the archive was deleted or never arrived.
        let emptied = self
            .folders
            .iter()
            .filter(|folder| !self.archives.iter().any(|archive| archive.version == Some(folder.number)))
            .map(|folder| KnownBuild {
                number: folder.number,
                version: folder.label.clone(),
                stage: None,
                configuration: None,
                platform: None,
                source: KnownBuildSource::Cloud,
                in_progress: false,
                author: String::new(),
                built_at: folder.modified_at.clone(),
                run_id: None,
            });
        archived.chain(emptied).collect()
    }
}

pub fn scan_archives(catalog: &dyn RemoteCatalog, profile: &BuildProfile) -> Result<ArchiveScan, String> {
    let naming = ArchiveNaming::for_profile(profile);
    let target = &profile.output_config.cloud_target;
    let only_known_names_at_top = uploads_to_drive_root(target);

    let mut scan = ArchiveScan::default();
    let mut level: HashMap<String, Vec<String>> = HashMap::from([(upload_root_id(target).to_string(), Vec::new())]);
    let mut visited = 0usize;
    for depth in 0..MAX_DEPTH {
        let parents: Vec<String> = level.keys().cloned().collect();
        if parents.is_empty() {
            break;
        }
        let mut next_level = HashMap::new();
        let entries = catalog.children(&parents)?;
        if depth == 0 {
            scan.top_entries = entries.clone();
        }
        for entry in entries {
            // My Drive answers to "root" but its children carry its real id.
            let folders = level.get(&entry.parent_id).cloned().unwrap_or_default();
            let mut names: Vec<&str> = folders.iter().map(String::as_str).collect();
            if !entry.is_folder {
                scan.archives.extend(naming.archive(&entry, &names));
                continue;
            }
            if entry.name == REGISTRY_FOLDER || visited >= MAX_FOLDERS {
                continue;
            }
            let version = naming.version_in(&[&entry.name]);
            let is_known_name = version.is_some() || entry.name.to_lowercase().contains(&naming.project_name);
            if depth == 0 && only_known_names_at_top && !is_known_name {
                continue;
            }
            visited += 1;
            names.push(&entry.name);
            if let Some((number, label)) = version.filter(|_| naming.belongs_to_project(&names)) {
                scan.folders.push(VersionedFolder { number, label, modified_at: entry.modified_at.clone() });
            }
            let trail = names.into_iter().map(str::to_string).collect();
            next_level.insert(entry.id, trail);
        }
        level = next_level;
    }
    scan.archives.sort_by(|a, b| b.modified_at.cmp(&a.modified_at));
    Ok(scan)
}

/// The project's build archives in the cloud, newest first, whoever sent them.
pub fn list_build_archives(
    data_dir: &Path,
    profile: &BuildProfile,
    settings: &GlobalSettings,
) -> Result<Vec<RemoteBuildArchive>, String> {
    let catalog = open_catalog(data_dir, profile, settings)?;
    Ok(scan_archives(catalog.as_ref(), profile)?.archives)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cloud_storage::version_registry::tests::{draft, registry, FakeCatalog};
    use crate::models::CloudUploadTarget;
    use crate::storage::create_blank_profile;

    fn profile(organization: &str, folder: &str, zip: &str) -> BuildProfile {
        let mut profile = create_blank_profile("Egg Smash", "D:\\Builds");
        profile.uproject_path = "EggSmash.uproject".to_string();
        profile.version_config.version_template = "{major}.{minor}.{patch}.{build}".to_string();
        profile.version_config.pre_release = "dev".to_string();
        profile.output_config.organize_builds = !organization.is_empty();
        profile.output_config.organization_pattern = organization.to_string();
        profile.output_config.folder_name_pattern = folder.to_string();
        profile.output_config.zip_name_pattern = zip.to_string();
        profile.output_config.cloud_target =
            CloudUploadTarget { folder_id: "root".to_string(), drive_id: "drive".to_string(), ..Default::default() };
        profile
    }

    fn versions(scan: &ArchiveScan) -> Vec<String> {
        let mut labels: Vec<String> = scan.known_builds().into_iter().map(|build| build.version).collect();
        labels.sort();
        labels
    }

    #[test]
    fn dated_folders_tell_the_version_of_the_archive_inside() {
        let catalog = FakeCatalog::default();
        for (folder, zip) in [("26122026-0.1.0.21.dev", "EggSmash.zip"), ("26122026-0.1.0.22.dev", "EggSmash_Development.zip")] {
            let folder = catalog.add("root", folder, true);
            catalog.add(&folder.id, zip, false);
        }
        catalog.add("root", "27122026-0.1.0.23.dev", true);
        catalog.add("root", "notes.txt", false);
        registry(&catalog, "EggSmash").create(&draft(40, "pc-b")).unwrap();

        let scan = scan_archives(&catalog, &profile("{Date}-{Version}.{Stage}", "{ProjectName}", "{FolderName}.zip")).unwrap();
        assert_eq!(versions(&scan), ["0.1.0.21-dev", "0.1.0.22-dev"]);
        let newest = &scan.archives[0];
        assert_eq!(newest.folder_name, "26122026-0.1.0.22.dev");
        assert_eq!(newest.configuration, Some(BuildConfiguration::Development));
        assert_eq!(scan.archives[1].configuration, None);

        let without_project = profile("{Date}-{Version}.{Stage}", "Build", "Build.zip");
        assert_eq!(versions(&scan_archives(&catalog, &without_project).unwrap()).last().unwrap(), "0.1.0.23-dev");
    }

    #[test]
    fn nested_folders_shared_by_two_games_are_told_apart() {
        let catalog = FakeCatalog::default();
        for (game, build) in [("EggSmash", 7), ("OtherGame", 99)] {
            let mut parent = "root".to_string();
            for name in [game, "internal", "PC", "Default", "2026-12"] {
                parent = catalog.add(&parent, name, true).id;
            }
            catalog.add(&parent, &format!("{game}_internal_PC_Default_v0.1.0.{build}-dev+b{build}_Shipping.zip"), false);
        }
        let organized = profile(
            "{ProjectName}/{Channel}/{Platform}/{Variant}/{Year}-{Month}",
            "v{Version}-{Stage}+b{Build}_{Config}_{ShortCommit}",
            "{ProjectName}_{Channel}_{Platform}_{Variant}_v{Version}-{Stage}+b{Build}_{Config}.zip",
        );
        let scan = scan_archives(&catalog, &organized).unwrap();
        assert_eq!(versions(&scan), ["0.1.0.7-dev"]);
        assert_eq!(scan.archives[0].platform.as_deref(), Some("Win64"));
        assert_eq!(scan.archives[0].configuration, Some(BuildConfiguration::Shipping));
    }

    #[test]
    fn unrelated_folders_at_the_top_of_a_drive_are_not_opened() {
        let catalog = FakeCatalog::default();
        let photos = catalog.add("root", "Photos", true);
        catalog.add(&photos.id, "EggSmash-0.1.0.50.zip", false);
        let builds = catalog.add("root", "26122026-0.1.0.21.dev", true);
        catalog.add(&builds.id, "EggSmash.zip", false);
        let mut at_root = profile("{Date}-{Version}.{Stage}", "{ProjectName}", "{FolderName}.zip");
        assert_eq!(versions(&scan_archives(&catalog, &at_root).unwrap()), ["0.1.0.21-dev"]);

        at_root.output_config.cloud_target = CloudUploadTarget { drive_id: "root".to_string(), ..Default::default() };
        assert_eq!(versions(&scan_archives(&catalog, &at_root).unwrap()), ["0.1.0.21-dev"]);
        at_root.output_config.cloud_target.folder_id = photos.id.clone();
        assert_eq!(versions(&scan_archives(&catalog, &at_root).unwrap()), ["0.1.0.50"]);
    }
}
