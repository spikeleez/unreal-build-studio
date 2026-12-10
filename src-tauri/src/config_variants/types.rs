use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConfigOverrideOperation {
    Set,
    AddUnique,
    Add,
    Remove,
    Clear,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigOverrideChange {
    pub section: String,
    pub key: String,
    pub operation: ConfigOverrideOperation,
    pub value: String,
    pub affected_entries: usize,
    pub applied: bool,
}

#[derive(Debug, Clone, Default)]
pub struct OverlayMergeResult {
    pub content: String,
    pub changes: Vec<ConfigOverrideChange>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigVariantFile {
    pub source_relative_path: String,
    pub target_relative_path: String,
    pub overlay_kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigVariant {
    pub name: String,
    pub display_name: String,
    pub description: String,
    pub root_dir: String,
    pub files: Vec<ConfigVariantFile>,
    pub ignored_files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigVariantFilePreview {
    pub target_relative_path: String,
    pub target_exists: bool,
    pub merged_content: String,
    pub changes: Vec<ConfigOverrideChange>,
    pub warnings: Vec<String>,
}
