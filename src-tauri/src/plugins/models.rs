use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum PluginContents {
    #[default]
    ReadyToUse,
    /// Compiled only as a test, and left without the binaries.
    SourceOnly,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PluginPackageConfig {
    /// Engines of the last package, repeated by the button of the card.
    pub engine_ids: Vec<String>,
    /// Game platforms compiled besides the Windows editor.
    pub platforms: Vec<String>,
    pub contents: PluginContents,
    pub create_zip: bool,
    pub strict_includes: bool,
    pub unversioned: bool,
    /// Empty uses the default builds folder.
    pub output_root_dir: String,
    pub extra_args: String,
}

impl Default for PluginPackageConfig {
    fn default() -> Self {
        Self {
            engine_ids: Vec::new(),
            platforms: vec!["Win64".to_string()],
            contents: PluginContents::default(),
            create_zip: true,
            strict_includes: false,
            unversioned: false,
            output_root_dir: String::new(),
            extra_args: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginProfile {
    pub id: String,
    pub name: String,
    pub uplugin_path: String,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub package_config: PluginPackageConfig,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PluginDependency {
    pub name: String,
    /// Empty when the plugin is not beside this one, so it has to come with the engine.
    pub uplugin_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginInspection {
    pub friendly_name: String,
    pub version: String,
    pub icon_data_url: Option<String>,
    pub has_code: bool,
    pub dependencies: Vec<PluginDependency>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginCopy {
    pub uplugin_path: String,
    pub project_name: String,
    pub version: String,
}

/// One plugin found on the PC, with every project that carries a copy of it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredPlugin {
    pub friendly_name: String,
    pub icon_data_url: Option<String>,
    /// Newest first.
    pub copies: Vec<PluginCopy>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PluginEngineTarget {
    pub engine_id: String,
    pub engine_version: String,
}
