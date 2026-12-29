use super::descriptor::{file_stem, is_descriptor, PluginDescriptor};
use super::icon::read_custom_icon;
use super::models::{DiscoveredPlugin, PluginCopy};
use crate::path_keys::normalize_path_key;
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;
use walkdir::WalkDir;

const MAX_PLUGIN_DEPTH: usize = 6;

struct FoundPlugin {
    uplugin_path: PathBuf,
    project_name: String,
    descriptor: PluginDescriptor,
}

/// `.uplugin` files under a folder. As in Unreal, a plugin never contains another one.
pub fn descriptors_in(dir: &Path, max_depth: usize) -> Vec<PathBuf> {
    let paths: Vec<PathBuf> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .collect();
    if let Some(descriptor) = paths.iter().find(|path| is_descriptor(path) && path.is_file()) {
        return vec![descriptor.clone()];
    }
    if max_depth == 0 {
        return Vec::new();
    }
    paths
        .iter()
        .filter(|path| path.is_dir())
        .flat_map(|path| descriptors_in(path, max_depth - 1))
        .collect()
}

/// Folders where a project keeps plugins, with the ones it adds in the `.uproject`.
fn plugin_roots_of_project(uproject_path: &Path) -> Vec<PathBuf> {
    let Some(project_dir) = uproject_path.parent() else {
        return Vec::new();
    };
    let additional = fs::read_to_string(uproject_path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}')).ok())
        .and_then(|json| json.get("AdditionalPluginDirectories")?.as_array().cloned())
        .unwrap_or_default();
    std::iter::once(project_dir.join("Plugins"))
        .chain(additional.iter().filter_map(Value::as_str).map(|dir| project_dir.join(dir)))
        .collect()
}

pub fn plugins_of_project(uproject_path: &Path) -> Vec<PathBuf> {
    plugin_roots_of_project(uproject_path)
        .iter()
        .flat_map(|root| descriptors_in(root, MAX_PLUGIN_DEPTH))
        .collect()
}

/// Real location of the file, so a plugin reached through a link is not listed twice.
fn real_path(path: PathBuf) -> PathBuf {
    let canonical = fs::canonicalize(&path).unwrap_or(path);
    let text = canonical.to_string_lossy();
    PathBuf::from(text.strip_prefix("\\\\?\\").unwrap_or(&text))
}

/// Plugins kept inside the projects of this PC, one entry for each plugin.
pub fn discover_plugins(uproject_paths: &[String], engine_dirs: &[String]) -> Vec<DiscoveredPlugin> {
    let engine_keys: Vec<String> = engine_dirs
        .iter()
        .map(|dir| format!("{}\\engine\\", normalize_path_key(dir)))
        .collect();
    let mut seen = HashSet::new();
    let mut found = Vec::new();
    for uproject_path in uproject_paths.iter().map(Path::new) {
        for uplugin_path in plugins_of_project(uproject_path).into_iter().map(real_path) {
            let key = normalize_path_key(&uplugin_path.to_string_lossy());
            if engine_keys.iter().any(|engine| key.starts_with(engine)) || !seen.insert(key) {
                continue;
            }
            if let Ok(descriptor) = PluginDescriptor::read(&uplugin_path) {
                found.push(FoundPlugin {
                    uplugin_path,
                    project_name: file_stem(uproject_path),
                    descriptor,
                });
            }
        }
    }

    let mut plugins: Vec<DiscoveredPlugin> = group_copies(found)
        .into_iter()
        .filter_map(|mut copies| {
            if copies.len() > 1 {
                sort_newest_first(&mut copies, newest_source_change);
            }
            to_discovered(copies)
        })
        .collect();
    plugins.sort_by_cached_key(|plugin| plugin.friendly_name.to_lowercase());
    plugins
}

/// Copies of one plugin share the file name, which is its identity in Unreal, and the name people see.
/// Different plugins sometimes share only the first.
fn group_copies(found: Vec<FoundPlugin>) -> Vec<Vec<FoundPlugin>> {
    let mut groups: BTreeMap<(String, String), Vec<FoundPlugin>> = BTreeMap::new();
    for plugin in found {
        let key = (
            file_stem(&plugin.uplugin_path).to_lowercase(),
            plugin.descriptor.friendly_name.to_lowercase(),
        );
        groups.entry(key).or_default().push(plugin);
    }
    groups.into_values().collect()
}

/// `1.10` comes after `1.9`.
fn version_parts(version: &str) -> Vec<u64> {
    version
        .split(|c: char| !c.is_ascii_digit())
        .filter_map(|part| part.parse().ok())
        .collect()
}

fn sort_newest_first(
    copies: &mut [FoundPlugin],
    changed_at: impl Fn(&Path) -> Option<SystemTime>,
) {
    copies.sort_by_cached_key(|copy| {
        std::cmp::Reverse((
            copy.descriptor.version_number,
            version_parts(&copy.descriptor.version),
            changed_at(&copy.uplugin_path),
        ))
    });
}

fn newest_source_change(uplugin_path: &Path) -> Option<SystemTime> {
    let source = uplugin_path.parent()?.join("Source");
    WalkDir::new(source)
        .into_iter()
        .flatten()
        .filter(|entry| entry.file_type().is_file())
        .filter_map(|entry| entry.metadata().ok()?.modified().ok())
        .max()
}

fn to_discovered(copies: Vec<FoundPlugin>) -> Option<DiscoveredPlugin> {
    let newest = copies.first()?;
    Some(DiscoveredPlugin {
        friendly_name: newest.descriptor.friendly_name.clone(),
        icon_data_url: read_custom_icon(&newest.uplugin_path),
        copies: copies
            .iter()
            .map(|copy| PluginCopy {
                uplugin_path: copy.uplugin_path.to_string_lossy().replace('/', "\\"),
                project_name: copy.project_name.clone(),
                version: copy.descriptor.version.clone(),
            })
            .collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    fn temp_root() -> PathBuf {
        let root = std::env::temp_dir().join(format!("ubs_plugins_{}", Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        real_path(root)
    }

    fn write(path: &Path, content: &str) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, content).unwrap();
    }

    fn descriptor(name: &str, version: u32, version_name: &str) -> String {
        format!(r#"{{ "FriendlyName": "{name}", "Version": {version}, "VersionName": "{version_name}" }}"#)
    }

    #[test]
    fn copies_of_a_plugin_become_one_entry_with_the_newest_first() {
        let root = temp_root();
        let project = |name: &str| root.join(name).join(format!("{name}.uproject"));
        for name in ["Alpha", "Beta"] {
            write(&project(name), "{}");
        }
        let alpha = root.join("Alpha").join("Plugins");
        let beta = root.join("Beta").join("Plugins");
        write(&alpha.join("Dash").join("Dash.uplugin"), &descriptor("Dash", 1, "1.9"));
        write(&beta.join("Dash").join("Dash.uplugin"), &descriptor("dash", 1, "1.10"));
        write(&alpha.join("CommonSessions").join("CommonSessions.uplugin"), &descriptor("Common Sessions", 1, "1.0"));
        write(
            &beta.join("Sessions").join("CommonSessions.uplugin"),
            &descriptor("Common Sessions Framework", 1, "1.0"),
        );
        write(
            &beta.join("GameFeatures").join("Zone").join("ShooterZone").join("Zone.uplugin"),
            &descriptor("Zone", 1, "1.0"),
        );
        write(&beta.join("Dash").join("Extras").join("Hidden.uplugin"), &descriptor("Hidden", 1, "1.0"));

        let projects: Vec<String> = ["Alpha", "Beta"]
            .iter()
            .map(|name| project(name).to_string_lossy().to_string())
            .collect();
        let found = discover_plugins(&projects, &[]);
        let names: Vec<&str> = found.iter().map(|plugin| plugin.friendly_name.as_str()).collect();
        assert_eq!(names, vec!["Common Sessions", "Common Sessions Framework", "dash", "Zone"]);
        let dash: Vec<(&str, &str)> = found[2]
            .copies
            .iter()
            .map(|copy| (copy.project_name.as_str(), copy.version.as_str()))
            .collect();
        assert_eq!(dash, vec![("Beta", "1.10"), ("Alpha", "1.9")]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_shared_plugin_folder_is_listed_once_and_engine_plugins_never() {
        let root = temp_root();
        let engine = root.join("UE_5.9");
        write(&root.join("Shared").join("Dash").join("Dash.uplugin"), &descriptor("Dash", 1, "1.0"));
        write(
            &engine.join("Engine").join("Plugins").join("Marketplace").join("Fx").join("Fx.uplugin"),
            &descriptor("Fx", 1, "1.0"),
        );
        let uproject = r#"{ "AdditionalPluginDirectories": ["../Shared", "../UE_5.9/Engine/Plugins"] }"#;
        let mut projects = Vec::new();
        for name in ["Alpha", "Beta"] {
            let path = root.join(name).join(format!("{name}.uproject"));
            write(&path, uproject);
            projects.push(path.to_string_lossy().to_string());
        }

        let found = discover_plugins(&projects, &[engine.to_string_lossy().to_string()]);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].copies.len(), 1);
        let _ = fs::remove_dir_all(&root);
    }
}
