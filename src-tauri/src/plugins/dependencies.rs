use super::descriptor::{file_stem, PluginDescriptor};
use super::discovery::{descriptors_in, plugins_of_project};
use super::models::PluginDependency;
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

fn uproject_in(dir: &Path) -> Option<PathBuf> {
    fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|entry| entry.path())
        .find(|path| path.extension().is_some_and(|ext| ext.eq_ignore_ascii_case("uproject")))
}

/// Plugins of the same project or, for a plugin kept on its own, the ones in the folders next to it.
fn plugins_beside(uplugin_path: &Path) -> Vec<PathBuf> {
    let Some(plugin_dir) = uplugin_path.parent() else {
        return Vec::new();
    };
    match plugin_dir.ancestors().find_map(uproject_in) {
        Some(uproject) => plugins_of_project(&uproject),
        None => plugin_dir.parent().map(|dir| descriptors_in(dir, 1)).unwrap_or_default(),
    }
}

/// Plugins this one needs, with the ones they need in turn.
pub fn resolve_dependencies(uplugin_path: &Path, descriptor: &PluginDescriptor) -> Vec<PluginDependency> {
    if descriptor.required_plugins.is_empty() {
        return Vec::new();
    }
    let beside: HashMap<String, PathBuf> = plugins_beside(uplugin_path)
        .into_iter()
        .map(|path| (file_stem(&path).to_lowercase(), path))
        .collect();

    let mut seen = HashSet::from([file_stem(uplugin_path).to_lowercase()]);
    let mut pending: VecDeque<String> = descriptor.required_plugins.iter().cloned().collect();
    let mut dependencies = Vec::new();
    while let Some(name) = pending.pop_front() {
        let key = name.to_lowercase();
        if !seen.insert(key.clone()) {
            continue;
        }
        let path = beside.get(&key);
        if let Some(needed) = path.and_then(|path| PluginDescriptor::read(path).ok()) {
            pending.extend(needed.required_plugins);
        }
        dependencies.push(PluginDependency {
            name,
            uplugin_path: path
                .map(|path| path.to_string_lossy().to_string())
                .unwrap_or_default(),
        });
    }
    dependencies
}

/// Lowercase names of the plugins an engine carries. Walks thousands of folders.
pub fn engine_plugin_names(engine_dir: &Path) -> HashSet<String> {
    let engine = engine_dir.join("Engine");
    ["Plugins", "Platforms"]
        .iter()
        .flat_map(|folder| {
            WalkDir::new(engine.join(folder)).into_iter().filter_entry(|entry| {
                let name = entry.file_name().to_string_lossy();
                !matches!(
                    name.as_ref(),
                    "Binaries" | "Intermediate" | "Source" | "Content" | "Resources" | "Shaders" | "Config"
                )
            })
        })
        .flatten()
        .map(|entry| entry.into_path())
        .filter(|path| super::descriptor::is_descriptor(path))
        .map(|path| file_stem(&path).to_lowercase())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_plugin(plugins: &Path, name: &str, needs: &[&str]) -> PathBuf {
        let path = plugins.join(name).join(format!("{name}.uplugin"));
        let references: Vec<String> = needs
            .iter()
            .map(|need| format!(r#"{{ "Name": "{need}", "Enabled": true }}"#))
            .collect();
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, format!(r#"{{ "Plugins": [{}] }}"#, references.join(","))).unwrap();
        path
    }

    fn resolve(uplugin_path: &Path) -> Vec<(String, bool)> {
        resolve_dependencies(uplugin_path, &PluginDescriptor::read(uplugin_path).unwrap())
            .into_iter()
            .map(|dependency| (dependency.name, !dependency.uplugin_path.is_empty()))
            .collect()
    }

    #[test]
    fn follows_the_plugins_of_the_same_project() {
        let root = std::env::temp_dir().join(format!("ubs_deps_{}", uuid::Uuid::new_v4()));
        let plugins = root.join("Game").join("Plugins");
        let main = write_plugin(&plugins.join("Gameplay"), "Dash", &["Core", "GameplayAbilities"]);
        write_plugin(&plugins, "Core", &["Base", "Dash"]);
        write_plugin(&plugins, "Base", &[]);
        fs::write(root.join("Game").join("Game.uproject"), "{}").unwrap();

        assert_eq!(
            resolve(&main),
            vec![
                ("Core".to_string(), true),
                ("GameplayAbilities".to_string(), false),
                ("Base".to_string(), true),
            ]
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_plugin_on_its_own_looks_only_at_the_next_folders() {
        let root = std::env::temp_dir().join(format!("ubs_deps_{}", uuid::Uuid::new_v4()));
        let main = write_plugin(&root, "Dash", &["Core", "Deep"]);
        write_plugin(&root, "Core", &[]);
        write_plugin(&root.join("Other").join("Plugins"), "Deep", &[]);
        assert_eq!(resolve(&main), vec![("Core".to_string(), true), ("Deep".to_string(), false)]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn lists_the_plugins_of_an_engine() {
        let root = std::env::temp_dir().join(format!("ubs_deps_{}", uuid::Uuid::new_v4()));
        write_plugin(&root.join("Engine").join("Plugins").join("Runtime"), "GameplayAbilities", &[]);
        assert_eq!(engine_plugin_names(&root), HashSet::from(["gameplayabilities".to_string()]));
        let _ = fs::remove_dir_all(&root);
    }
}
