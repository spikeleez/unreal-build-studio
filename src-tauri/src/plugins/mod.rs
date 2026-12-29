mod dependencies;
mod descriptor;
mod discovery;
mod icon;
mod models;
mod package_plan;
mod packager;

pub use discovery::discover_plugins;
pub use models::{DiscoveredPlugin, PluginEngineTarget, PluginInspection, PluginPackageConfig, PluginProfile};
pub use package_plan::PackageLayout;
pub use packager::{execute_plugin_package, PluginPackageRun};

use descriptor::PluginDescriptor;
use std::path::{Path, PathBuf};

pub fn output_root(config: &PluginPackageConfig, default_builds_root: &str) -> PathBuf {
    let chosen = config.output_root_dir.trim();
    crate::output_mgr::resolve_root_dir(if chosen.is_empty() { default_builds_root } else { chosen })
}

pub fn friendly_name(uplugin_path: &Path) -> Result<String, String> {
    PluginDescriptor::read(uplugin_path).map(|descriptor| descriptor.friendly_name)
}

pub fn package_layout(
    plugin: &PluginProfile,
    engine_version: &str,
    default_builds_root: &str,
) -> Result<PackageLayout, String> {
    let uplugin_path = Path::new(&plugin.uplugin_path);
    let version = PluginDescriptor::read(uplugin_path)?.version;
    let root = output_root(&plugin.package_config, default_builds_root);
    Ok(PackageLayout::new(&root, &descriptor::file_stem(uplugin_path), &version, engine_version))
}

pub fn inspect_plugin(uplugin_path: &Path) -> Result<PluginInspection, String> {
    let descriptor = PluginDescriptor::read(uplugin_path)?;
    Ok(PluginInspection {
        icon_data_url: icon::read_custom_icon(uplugin_path),
        dependencies: dependencies::resolve_dependencies(uplugin_path, &descriptor),
        friendly_name: descriptor.friendly_name,
        version: descriptor.version,
        has_code: descriptor.has_code,
    })
}
