use super::overlay::OverlayRegistry;
use super::types::{ConfigVariant, ConfigVariantFile};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path, PathBuf};
use walkdir::WalkDir;

const VARIANTS_PARENT_DIR_NAME: &str = "Build";
const VARIANTS_DIR_NAME: &str = "Variants";
pub const VARIANT_MANIFEST_FILE: &str = "Variant.json";
pub(super) const PROJECT_CONFIG_DIR: &str = "Config";

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(super) struct VariantManifest {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) display_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) description: Option<String>,
}

pub fn variants_root(project_dir: &Path) -> PathBuf {
    project_dir
        .join(VARIANTS_PARENT_DIR_NAME)
        .join(VARIANTS_DIR_NAME)
}

pub fn discover_config_variants(
    project_dir: &Path,
    registry: &OverlayRegistry,
) -> Vec<ConfigVariant> {
    let root = variants_root(project_dir);
    let Ok(read_dir) = fs::read_dir(&root) else {
        return Vec::new();
    };
    let mut variants: Vec<ConfigVariant> = read_dir
        .flatten()
        .filter(|entry| entry.file_type().map(|t| t.is_dir()).unwrap_or(false))
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().to_string();
            if is_hidden(&name) {
                return None;
            }
            Some(load_variant(&entry.path(), &name, registry))
        })
        .collect();
    variants.sort_by_key(|variant| variant.name.to_ascii_lowercase());
    variants
}

pub fn find_config_variant(
    project_dir: &Path,
    name: &str,
    registry: &OverlayRegistry,
) -> Result<ConfigVariant, String> {
    let wanted = name.trim();
    discover_config_variants(project_dir, registry)
        .into_iter()
        .find(|variant| variant.name.eq_ignore_ascii_case(wanted))
        .ok_or_else(|| {
            format!(
                "Variant de config '{wanted}' não encontrada em {}.",
                variants_root(project_dir).display()
            )
        })
}

pub(super) fn load_variant(dir: &Path, name: &str, registry: &OverlayRegistry) -> ConfigVariant {
    let manifest = read_manifest(dir);
    let mut files = Vec::new();
    let mut ignored_files = Vec::new();

    for entry in WalkDir::new(dir)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| e.depth() == 0 || !is_hidden(&e.file_name().to_string_lossy()))
        .flatten()
        .filter(|e| e.file_type().is_file())
    {
        let Ok(relative) = entry.path().strip_prefix(dir) else {
            continue;
        };
        if relative == Path::new(VARIANT_MANIFEST_FILE) {
            continue;
        }
        let source_relative_path = to_forward_slashes(relative);
        match registry.find(relative) {
            Some(overlay) => files.push(ConfigVariantFile {
                source_relative_path,
                target_relative_path: to_forward_slashes(&map_to_project_path(relative)),
                overlay_kind: overlay.kind().to_string(),
            }),
            None => ignored_files.push(source_relative_path),
        }
    }
    files.sort_by(|a, b| a.target_relative_path.cmp(&b.target_relative_path));
    ignored_files.sort();

    ConfigVariant {
        name: name.to_string(),
        display_name: manifest
            .display_name
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| name.to_string()),
        description: manifest.description.unwrap_or_default(),
        root_dir: dir.to_string_lossy().to_string(),
        files,
        ignored_files,
    }
}

fn read_manifest(dir: &Path) -> VariantManifest {
    fs::read_to_string(dir.join(VARIANT_MANIFEST_FILE))
        .ok()
        .and_then(|raw| serde_json::from_str(raw.trim_start_matches('\u{feff}')).ok())
        .unwrap_or_default()
}

/// Files may live under `Config/` inside the variant or directly at its root; both land in the project's `Config/`.
pub fn map_to_project_path(variant_relative: &Path) -> PathBuf {
    let starts_with_config = matches!(
        variant_relative.components().next(),
        Some(Component::Normal(first)) if first.to_string_lossy().eq_ignore_ascii_case(PROJECT_CONFIG_DIR)
    );
    if starts_with_config {
        let rest: PathBuf = variant_relative.components().skip(1).collect();
        Path::new(PROJECT_CONFIG_DIR).join(rest)
    } else {
        Path::new(PROJECT_CONFIG_DIR).join(variant_relative)
    }
}

pub(super) fn to_forward_slashes(path: &Path) -> String {
    path.components()
        .map(|c| c.as_os_str().to_string_lossy().to_string())
        .collect::<Vec<String>>()
        .join("/")
}

pub(super) fn is_hidden(name: &str) -> bool {
    name.starts_with('.')
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_project(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("ubs_variants_{name}_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn maps_root_and_config_files_to_project_config() {
        assert_eq!(
            map_to_project_path(Path::new("DefaultEngine.ini")),
            Path::new("Config").join("DefaultEngine.ini")
        );
        assert_eq!(
            map_to_project_path(
                &Path::new("config")
                    .join("Windows")
                    .join("WindowsEngine.ini")
            ),
            Path::new("Config")
                .join("Windows")
                .join("WindowsEngine.ini")
        );
    }

    #[test]
    fn discovers_variants_with_manifest_and_ignored_files() {
        let project = temp_project("discover");
        let no_steam = variants_root(&project).join("NoSteam").join("Config");
        fs::create_dir_all(&no_steam).unwrap();
        fs::write(
            no_steam.join("DefaultEngine.ini"),
            "[OnlineSubsystem]\nDefaultPlatformService=Null\n",
        )
        .unwrap();
        fs::write(
            variants_root(&project)
                .join("NoSteam")
                .join(VARIANT_MANIFEST_FILE),
            r#"{"displayName":"Sem Steam","description":"Null OSS"}"#,
        )
        .unwrap();
        let spacewar = variants_root(&project).join("Spacewar");
        fs::create_dir_all(&spacewar).unwrap();
        fs::write(
            spacewar.join("DefaultEngine.ini"),
            "[OnlineSubsystemSteam]\nSteamDevAppId=480\n",
        )
        .unwrap();
        fs::write(spacewar.join("README.md"), "notes").unwrap();

        let registry = OverlayRegistry::default();
        let variants = discover_config_variants(&project, &registry);
        assert_eq!(variants.len(), 2);
        assert_eq!(variants[0].name, "NoSteam");
        assert_eq!(variants[0].display_name, "Sem Steam");
        assert_eq!(
            variants[0].files[0].target_relative_path,
            "Config/DefaultEngine.ini"
        );
        assert_eq!(variants[1].ignored_files, vec!["README.md".to_string()]);
        assert!(find_config_variant(&project, "spacewar", &registry).is_ok());
        assert!(find_config_variant(&project, "Missing", &registry).is_err());

        let _ = fs::remove_dir_all(&project);
    }
}
