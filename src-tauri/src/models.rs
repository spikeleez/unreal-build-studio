use crate::plugins::PluginEngineTarget;
use crate::versioning::VersionNumber;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum BuildConfiguration {
    Development,
    Shipping,
    DebugGame,
    Test,
}

impl BuildConfiguration {
    pub const ALL: [BuildConfiguration; 4] = [
        BuildConfiguration::Development,
        BuildConfiguration::Shipping,
        BuildConfiguration::DebugGame,
        BuildConfiguration::Test,
    ];

    pub fn as_str(&self) -> &'static str {
        match self {
            BuildConfiguration::Development => "Development",
            BuildConfiguration::Shipping => "Shipping",
            BuildConfiguration::DebugGame => "DebugGame",
            BuildConfiguration::Test => "Test",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|configuration| configuration.as_str().eq_ignore_ascii_case(name.trim()))
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum GitSyncMode {
    /// The open branch builds in the working copy, any other one in the build copy.
    /// Keeps the name it had when it switched branches, so older versions can read shared configs.
    #[serde(rename = "direct_safe")]
    Automatic,
    /// Always builds in the build copy, even the open branch.
    IsolatedWorktree,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum GitTargetMode {
    DefaultBranch,
    Branch,
    Commit,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum GitDirtyPolicy {
    Abort,
    AutoStash,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MapSelectionMode {
    Selected,
    CookAll,
    MapsOnly,
    IniDefault,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum OutputRetentionPolicy {
    ReplacePrevious,
    KeepLastN,
    KeepAll,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum OutputDateFormat {
    #[default]
    DdMmYyyy,
    YyyyMmDd,
    DdMmYyyyCompact,
    YyyyMmDdCompact,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum OutputPlatformFormat {
    #[default]
    Unreal,
    Friendly,
    OsName,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum IdeKind {
    Rider,
    #[serde(rename = "visualstudio")]
    VisualStudio,
    #[serde(rename = "vscode")]
    VsCode,
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum BuildStatus {
    Success,
    Failed,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum ProfileAccentColor {
    #[default]
    Mint,
    Blue,
    #[serde(rename = "titanium", alias = "indigo")]
    Titanium,
    Purple,
    Pink,
    Orange,
    Yellow,
    #[serde(rename = "ruby", alias = "cyan")]
    Ruby,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum ThemeMode {
    #[default]
    Dark,
    Onyx,
    Light,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
pub enum AppLanguage {
    #[default]
    #[serde(rename = "pt-BR")]
    PtBr,
    #[serde(rename = "en")]
    En,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum UpdateChannel {
    #[default]
    Stable,
    Beta,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum CloseBehavior {
    #[default]
    Ask,
    Tray,
    Exit,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum SidebarMode {
    #[default]
    Expanded,
    Compact,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum NotificationMode {
    #[default]
    BannerAndSound,
    BannerOnly,
    SoundOnly,
    Off,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum NotificationSoundPreset {
    #[default]
    Chime,
    Pulse,
    Bell,
    Synth,
}

fn default_true() -> bool {
    true
}

fn default_notification_volume() -> u8 {
    75
}

pub const DEFAULT_UI_SCALE_PERCENT: u16 = 100;
pub const MIN_UI_SCALE_PERCENT: u16 = 75;
pub const MAX_UI_SCALE_PERCENT: u16 = 150;

fn default_ui_scale_percent() -> u16 {
    DEFAULT_UI_SCALE_PERCENT
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum TextSize {
    Small,
    Default,
    #[default]
    Large,
    ExtraLarge,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum MotionLevel {
    System,
    Off,
    Subtle,
    #[default]
    Standard,
    Expressive,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum LayoutDensity {
    #[default]
    Compact,
    Elegant,
    Spacious,
}

pub const DEFAULT_FONT_FAMILY: &str = "Inter";

fn default_font_family() -> String {
    DEFAULT_FONT_FAMILY.to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceSettings {
    #[serde(default = "default_ui_scale_percent")]
    pub ui_scale_percent: u16,
    #[serde(default)]
    pub text_size: TextSize,
    #[serde(default)]
    pub motion_level: MotionLevel,
    #[serde(default)]
    pub layout_density: LayoutDensity,
    #[serde(default = "default_font_family")]
    pub font_family: String,
}

impl Default for AppearanceSettings {
    fn default() -> Self {
        Self {
            ui_scale_percent: DEFAULT_UI_SCALE_PERCENT,
            text_size: TextSize::default(),
            motion_level: MotionLevel::default(),
            layout_density: LayoutDensity::default(),
            font_family: default_font_family(),
        }
    }
}

impl AppearanceSettings {
    pub fn webview_zoom_factor(&self) -> f64 {
        f64::from(
            self.ui_scale_percent
                .clamp(MIN_UI_SCALE_PERCENT, MAX_UI_SCALE_PERCENT),
        ) / 100.0
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum ParticleColorMode {
    #[default]
    Solid,
    Rainbow,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum ParticleStyle {
    #[default]
    Echo,
    Magnet,
    Ripples,
    Swirl,
}

/// Background particles of the Hub. Everything but `spacing` (pixels) is a percentage.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct ParticleSettings {
    pub enabled: bool,
    pub color_mode: ParticleColorMode,
    pub color: String,
    pub color_speed: u16,
    pub opacity: u16,
    pub spacing: u16,
    pub size: u16,
    pub style: ParticleStyle,
    pub radius: u16,
    pub force: u16,
    pub wave_strength: u16,
    pub wave_speed: u16,
    pub persistence: u16,
    pub click_wave: bool,
}

impl Default for ParticleSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            color_mode: ParticleColorMode::default(),
            color: "#d97757".to_string(),
            color_speed: 100,
            opacity: 100,
            spacing: 18,
            size: 100,
            style: ParticleStyle::default(),
            radius: 100,
            force: 100,
            wave_strength: 100,
            wave_speed: 100,
            persistence: 100,
            click_wave: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineInstallation {
    pub id: String,
    pub name: String,
    pub version: String,
    pub major_version: u32,
    pub minor_version: u32,
    pub patch_version: u32,
    pub changelist: u64,
    pub branch_name: String,
    pub install_dir: String,
    pub source: String,
    pub is_valid: bool,
    /// Installed by the Epic Games Launcher, not compiled from the source code.
    #[serde(default)]
    pub is_launcher: bool,
    /// Platforms this installation can compile games for.
    #[serde(default)]
    pub game_platforms: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeInstallation {
    pub id: String,
    pub name: String,
    pub kind: IdeKind,
    pub executable_path: String,
    pub args_template: String,
    pub detected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnrealTargetInfo {
    pub name: String,
    pub target_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredMap {
    pub name: String,
    pub package_path: String,
    pub disk_path: String,
    pub plugin_name: Option<String>,
    pub is_default_game_map: bool,
    pub is_editor_startup_map: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectInspection {
    pub uproject_path: String,
    pub project_dir: String,
    pub project_name: String,
    pub display_name: String,
    pub engine_association: String,
    pub has_cpp_source: bool,
    pub targets: Vec<UnrealTargetInfo>,
    pub maps: Vec<DiscoveredMap>,
    pub ini_project_version: String,
    pub sln_path: Option<String>,
    pub git_repo_root: Option<String>,
    #[serde(default)]
    pub thumbnail_data_url: Option<String>,
    #[serde(default)]
    pub config_variants: Vec<crate::config_variants::ConfigVariant>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HubProjectQuickInfo {
    pub uproject_path: String,
    pub project_dir: String,
    pub project_name: String,
    pub display_name: String,
    pub engine_association: String,
    pub has_cpp_source: bool,
    pub targets: Vec<UnrealTargetInfo>,
    pub ini_project_version: String,
    pub sln_path: Option<String>,
    pub git_repo_root: Option<String>,
    pub git_branch: String,
    #[serde(default)]
    pub git_default_branch: String,
    pub git_dirty: bool,
    pub github_owner_repo: Option<String>,
    pub thumbnail_data_url: Option<String>,
    #[serde(default)]
    pub has_repo_config: bool,
    #[serde(default)]
    pub repo_config_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRepoPreset {
    #[serde(default)]
    pub unreal_config: Option<UnrealBuildConfig>,
    #[serde(default)]
    pub steam_set_live_branch: Option<String>,
    #[serde(default)]
    pub steam_preview_only: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRepoConfig {
    pub schema_version: u32,
    #[serde(default)]
    pub project_name: String,
    #[serde(default)]
    pub engine_association: String,
    #[serde(default)]
    pub updated_at: String,
    #[serde(default)]
    pub presets: std::collections::HashMap<String, ProjectRepoPreset>,
    pub git_config: GitProfileConfig,
    pub version_config: VersionConfig,
    pub unreal_config: UnrealBuildConfig,
    pub output_config: OutputConfig,
    pub steam_config: SteamConfig,
    #[serde(default)]
    pub automation: AutomationConfig,
    #[serde(default)]
    pub notification_config: NotificationConfig,
    /// Absent in files saved before sequences existed, so they never erase the local ones.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sequences: Option<Vec<BuildSequence>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRepoConfigStatus {
    pub found: bool,
    pub config_path: Option<String>,
    pub file_name: String,
    pub has_local_overrides: bool,
    pub config: Option<ProjectRepoConfig>,
    pub available_presets: Vec<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitBranchInfo {
    pub name: String,
    pub full_name: String,
    pub is_remote: bool,
    pub is_current: bool,
    pub last_commit_hash: String,
    pub last_commit_short: String,
    pub last_commit_subject: String,
    pub last_commit_author: String,
    pub last_commit_date: String,
    #[serde(default)]
    pub ahead: u32,
    #[serde(default)]
    pub behind: u32,
    #[serde(default)]
    pub has_remote: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitSubmoduleSyncResult {
    pub has_submodules: bool,
    pub total_submodules: usize,
    pub updated_count: usize,
    pub repaired_paths: Vec<String>,
    pub used_https_fallback: bool,
    pub status: GitRepoStatus,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitBranchesSnapshot {
    pub is_git_repo: bool,
    pub repo_root: String,
    pub current_branch: Option<String>,
    pub branches: Vec<GitBranchInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitWorktreeInfo {
    pub path: String,
    pub branch: String,
    pub head: String,
    pub is_main: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitRepoStatus {
    pub is_git_repo: bool,
    pub repo_root: String,
    pub remote_url: Option<String>,
    pub github_owner_repo: Option<String>,
    pub current_branch: Option<String>,
    pub current_commit: Option<String>,
    pub current_short_commit: Option<String>,
    pub default_branch: String,
    pub is_dirty: bool,
    pub dirty_files_count: usize,
    pub dirty_summary: Vec<String>,
    pub ahead: i32,
    pub behind: i32,
    pub branches: Vec<GitBranchInfo>,
    pub tags: Vec<String>,
    pub worktrees: Vec<GitWorktreeInfo>,
    #[serde(default)]
    pub has_submodules: bool,
    #[serde(default)]
    pub submodule_warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitCommitInfo {
    pub hash: String,
    pub short_hash: String,
    pub subject: String,
    pub author_name: String,
    pub author_email: String,
    pub date_iso: String,
    pub refs: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubPrInfo {
    pub number: u64,
    pub title: String,
    pub head_ref: String,
    pub base_ref: String,
    pub author: String,
    pub updated_at: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubRepoSummary {
    pub full_name: String,
    pub default_branch: String,
    pub html_url: String,
    pub is_private: bool,
    pub open_prs: Vec<GitHubPrInfo>,
    pub latest_release_tag: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitProfileConfig {
    pub enabled_in_pipeline: bool,
    pub sync_mode: GitSyncMode,
    /// Custom folder for the build copy. Empty uses the default worktree root.
    pub worktree_path: String,
    /// Keeps the build copy after the build, so the next one only compiles what changed.
    #[serde(default)]
    pub keep_build_copy: bool,
    /// Builds whichever branch is open in the working copy, ignoring the target below.
    #[serde(default)]
    pub follow_checkout: bool,
    pub target_mode: GitTargetMode,
    pub target_branch: String,
    pub target_commit: Option<String>,
    pub auto_pull: bool,
    /// Unused since builds stopped switching the working copy. Versions before 3.0 require it in
    /// shared configs, like `restore_branch_after_build`.
    pub dirty_policy: GitDirtyPolicy,
    pub restore_branch_after_build: bool,
    #[serde(default)]
    pub lfs_pull: bool,
    #[serde(default)]
    pub tag_on_success: bool,
    #[serde(default = "default_tag_pattern")]
    pub tag_pattern: String,
    #[serde(default)]
    pub push_tag: bool,
}

impl GitProfileConfig {
    /// Branch picked for the builds. `None` for the default branch, the open one or a fixed commit.
    pub fn chosen_branch(&self) -> Option<&str> {
        let branch = self.target_branch.trim();
        (!self.follow_checkout && self.target_mode == GitTargetMode::Branch && !branch.is_empty())
            .then_some(branch)
    }
}

pub fn default_tag_pattern() -> String {
    "v{version}-b{build}".to_string()
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum HookStage {
    BeforeGit,
    AfterGit,
    BeforeUnreal,
    AfterUnreal,
    AfterZip,
    BeforeSteam,
    AfterSteam,
    OnSuccess,
    OnFailure,
}

impl HookStage {
    pub fn as_str(&self) -> &'static str {
        match self {
            HookStage::BeforeGit => "before_git",
            HookStage::AfterGit => "after_git",
            HookStage::BeforeUnreal => "before_unreal",
            HookStage::AfterUnreal => "after_unreal",
            HookStage::AfterZip => "after_zip",
            HookStage::BeforeSteam => "before_steam",
            HookStage::AfterSteam => "after_steam",
            HookStage::OnSuccess => "on_success",
            HookStage::OnFailure => "on_failure",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PipelineHook {
    pub id: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub label: String,
    pub stage: HookStage,
    pub command: String,
    #[serde(default)]
    pub working_dir: String,
    #[serde(default)]
    pub continue_on_error: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvironmentVariable {
    pub key: String,
    #[serde(default)]
    pub value: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutomationConfig {
    #[serde(default)]
    pub hooks: Vec<PipelineHook>,
    #[serde(default)]
    pub environment: Vec<EnvironmentVariable>,
    #[serde(default = "default_true")]
    pub run_preflight: bool,
}

impl Default for AutomationConfig {
    fn default() -> Self {
        Self {
            hooks: Vec::new(),
            environment: Vec::new(),
            run_preflight: true,
        }
    }
}

impl AutomationConfig {
    pub fn enabled_environment(&self) -> Vec<(String, String)> {
        self.environment
            .iter()
            .filter(|v| v.enabled && !v.key.trim().is_empty())
            .map(|v| (v.key.trim().to_string(), v.value.clone()))
            .collect()
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum SmartIncrementMode {
    #[default]
    BuildOnly,
    AutoPatch,
    AutoMinor,
    AutoMajor,
    Manual,
}

/// Portable anchor of the last completed build, persisted inside exported profiles and repo configs
/// so teammates importing a profile continue the build sequence without collisions.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct VersionLedger {
    #[serde(default)]
    pub last_build_number: u32,
    #[serde(default)]
    pub last_version: String,
    #[serde(default)]
    pub last_major: u32,
    #[serde(default)]
    pub last_minor: u32,
    #[serde(default)]
    pub last_patch: u32,
    #[serde(default)]
    pub last_build_status: Option<BuildStatus>,
    #[serde(default)]
    pub last_commit_sha: String,
    #[serde(default)]
    pub last_author: String,
    #[serde(default)]
    pub last_build_at_iso: String,
    #[serde(default)]
    pub last_platform: String,
    #[serde(default)]
    pub last_configuration: String,
    #[serde(default)]
    pub last_steam_build_id: Option<String>,
    #[serde(default)]
    pub next_suggested_build_number: u32,
    #[serde(default)]
    pub next_suggested_version: String,
}

/// What a build does with the version sequence. Absent means `Next`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum VersionChoice {
    #[default]
    Next,
    /// The last version again: another configuration of it, or a new build under the same number.
    Repeat,
    Exact { version: String },
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum KnownBuildSource {
    History,
    Cloud,
    /// The last build recorded in a profile that came from another machine.
    Ledger,
}

/// A build that already took a version, here or on a teammate's machine.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct KnownBuild {
    pub number: VersionNumber,
    pub version: String,
    /// `None` when the source does not tell, unlike an empty stage.
    pub stage: Option<String>,
    pub configuration: Option<String>,
    pub platform: Option<String>,
    pub source: KnownBuildSource,
    pub in_progress: bool,
    pub author: String,
    pub built_at: String,
    pub run_id: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum SharedVersionsState {
    /// The project does not send its builds to a cloud folder.
    #[default]
    Unlinked,
    Synced,
    /// Read from the last visit to the cloud, without going there now.
    Cached,
    /// The cloud did not answer; the last visit is used in its place.
    Offline,
}

/// How much of the team's builds a version was decided with.
#[derive(Debug, Clone, Serialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct SharedVersionsStatus {
    pub state: SharedVersionsState,
    pub checked_at: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VersionOutlook {
    pub next: String,
    pub next_build_number: u32,
    pub last: Option<KnownBuild>,
    /// The newest known builds, highest version first.
    pub builds: Vec<KnownBuild>,
    pub shared: SharedVersionsStatus,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VersionPreview {
    pub version: String,
    pub build_number: u32,
    /// Builds that already have this version.
    pub existing: Vec<KnownBuild>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionConfig {
    pub major: u32,
    pub minor: u32,
    pub patch: u32,
    pub build_number: u32,
    pub pre_release: String,
    pub auto_increment_build: bool,
    pub sync_to_default_game_ini: bool,
    pub version_template: String,
    pub steam_desc_template: String,
    #[serde(default)]
    pub release_notes: String,
    #[serde(default)]
    pub smart_increment_mode: SmartIncrementMode,
    #[serde(default = "default_true")]
    pub skip_failed_builds: bool,
    #[serde(default)]
    pub version_ledger: Option<VersionLedger>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnrealBuildConfig {
    pub enabled_in_pipeline: bool,
    pub platform: String,
    pub configuration: BuildConfiguration,
    /// Ordered list of configurations to build sequentially (e.g. Development + Shipping).
    /// Empty falls back to `[configuration]` for legacy profiles.
    #[serde(default)]
    pub configurations: Vec<BuildConfiguration>,
    pub target_name: String,
    pub distribution: bool,
    pub build_server_also: bool,
    pub server_platform: String,
    pub server_configuration: BuildConfiguration,
    pub server_target_name: String,
    pub map_selection_mode: MapSelectionMode,
    pub selected_maps: Vec<String>,
    pub step_build: bool,
    pub step_cook: bool,
    pub step_stage: bool,
    pub step_package: bool,
    pub step_archive: bool,
    pub pak: bool,
    pub iostore: bool,
    pub compressed: bool,
    pub make_binary_config: bool,
    pub prereqs: bool,
    pub no_bootstrap_exe: bool,
    pub crash_reporter: bool,
    pub clean: bool,
    pub incremental_cook: bool,
    pub iterative_deploy: bool,
    pub no_clean_stage: bool,
    pub fast_cook: bool,
    pub no_debug_info: bool,
    pub separate_debug_info: bool,
    pub map_file: bool,
    pub skip_cooking_editor_content: bool,
    pub ignore_cook_errors: bool,
    pub ignore_light_map_errors: bool,
    pub cook_partial_gc: bool,
    pub noxge: bool,
    pub unattended: bool,
    pub utf8_output: bool,
    pub zen_store: bool,
    pub cultures_to_cook: String,
    pub i18n_preset: String,
    pub sign_pak_key_file: String,
    pub package_encryption_key_file: String,
    pub cmdline: String,
    pub ubt_args: String,
    pub additional_build_options: String,
    pub additional_cooker_options: String,
    pub additional_pak_options: String,
    #[serde(default)]
    pub config_variant: String,
}

impl UnrealBuildConfig {
    pub fn selected_config_variant(&self) -> Option<&str> {
        Some(self.config_variant.trim()).filter(|name| !name.is_empty())
    }

    /// Ordered, deduplicated configurations selected for this profile (always at least one).
    pub fn effective_configurations(&self) -> Vec<BuildConfiguration> {
        let mut out = Vec::new();
        for cfg in &self.configurations {
            if !out.contains(cfg) {
                out.push(cfg.clone());
            }
        }
        if out.is_empty() {
            out.push(self.configuration.clone());
        }
        out
    }

    pub fn is_multi_configuration(&self) -> bool {
        self.effective_configurations().len() > 1
    }
}

pub const DEFAULT_ORGANIZATION_PATTERN: &str = "{Date}-{Platform}-v{Version}-{Stage}";

pub fn default_organization_pattern() -> String {
    DEFAULT_ORGANIZATION_PATTERN.to_string()
}

pub const DEFAULT_OUTPUT_CHANNELS: [&str; 4] = ["steam", "internal", "qa", "release"];

pub fn default_output_channels() -> Vec<String> {
    DEFAULT_OUTPUT_CHANNELS.iter().map(|c| c.to_string()).collect()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutputConfig {
    pub output_root_dir: String,
    pub folder_name_pattern: String,
    pub retention_policy: OutputRetentionPolicy,
    pub keep_last_count: usize,
    pub create_zip: bool,
    /// When `create_zip` is enabled, remove the uncompressed build folder after the pipeline finishes
    /// so only the `.zip` archive stays on disk.
    #[serde(default = "default_true")]
    pub delete_folder_after_zip: bool,
    pub zip_name_pattern: String,
    pub zip_output_dir: String,
    #[serde(default)]
    pub organize_builds: bool,
    #[serde(default = "default_organization_pattern")]
    pub organization_pattern: String,
    #[serde(default)]
    pub date_format: OutputDateFormat,
    #[serde(default)]
    pub platform_format: OutputPlatformFormat,
    /// Audience of the build (one of `GlobalSettings::output_channels`), used by the `{Channel}` token.
    #[serde(default)]
    pub channel: String,
    /// Extra destinations (`GlobalSettings::storage_targets`) the build is copied to after packaging.
    #[serde(default)]
    pub storage_target_ids: Vec<String>,
    /// Cloud direct upload configuration (e.g. Google Drive / Workspace Shared Drive).
    #[serde(default)]
    pub cloud_target: CloudUploadTarget,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum OutputDestinationMode {
    #[default]
    Manual,
    GoogleDrive,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum CloudAuthKind {
    #[default]
    GoogleOAuth,
    GoogleServiceAccount,
}

/// Non-secret metadata for a connected cloud storage account (stored in GlobalSettings).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CloudAccount {
    pub id: String,
    pub provider: CloudProviderKind,
    #[serde(default)]
    pub auth_kind: CloudAuthKind,
    pub label: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub quota_used_bytes: Option<u64>,
    #[serde(default)]
    pub quota_limit_bytes: Option<u64>,
    #[serde(default)]
    pub shared_drives_count: usize,
    pub connected_at: String,
    #[serde(default)]
    pub last_verified_at: Option<String>,
}

/// Secret material for a connected cloud account (encrypted inside DPAPI vault only).
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct CloudAccountSecret {
    #[serde(default)]
    pub client_id: String,
    #[serde(default)]
    pub client_secret: String,
    #[serde(default)]
    pub refresh_token: String,
    #[serde(default)]
    pub service_account_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CloudDriveRoot {
    pub id: String,
    pub name: String,
    pub is_shared_drive: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CloudRemoteFolder {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub drive_id: Option<String>,
    #[serde(default)]
    pub web_view_link: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CloudFolderBreadcrumb {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct CloudUploadTarget {
    #[serde(default)]
    pub mode: OutputDestinationMode,
    #[serde(default)]
    pub account_id: String,
    #[serde(default)]
    pub drive_id: String,
    #[serde(default)]
    pub drive_name: String,
    #[serde(default)]
    pub is_shared_drive: bool,
    #[serde(default)]
    pub folder_id: String,
    #[serde(default)]
    pub folder_name: String,
    #[serde(default)]
    pub folder_path_label: String,
    #[serde(default)]
    pub folder_breadcrumbs: Vec<CloudFolderBreadcrumb>,
    #[serde(default)]
    pub delete_local_after_upload: bool,
    #[serde(default = "default_true")]
    pub share_anyone_with_link: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CloudUploadRecord {
    pub provider: CloudProviderKind,
    pub account_label: String,
    pub drive_name: String,
    pub is_shared_drive: bool,
    pub file_id: String,
    pub file_name: String,
    pub web_view_link: String,
    pub size_bytes: u64,
}

/// A build of the project found in the cloud. What its names do not tell is `None`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteBuildArchive {
    pub file_id: String,
    pub file_name: String,
    pub folder_name: String,
    pub size_bytes: u64,
    pub modified_at: String,
    pub web_view_link: String,
    pub version_label: Option<String>,
    pub version: Option<VersionNumber>,
    pub configuration: Option<BuildConfiguration>,
    pub platform: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum StorageTargetKind {
    #[default]
    LocalDisk,
    SyncedFolder,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SyncProvider {
    Dropbox,
    GoogleDrive,
    OneDrive,
}

/// A folder builds can be copied to: another disk, or a folder kept in sync by a cloud client.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StorageTarget {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub kind: StorageTargetKind,
    #[serde(default)]
    pub provider: Option<SyncProvider>,
    pub root_path: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    /// Copies of the same profile kept in this target; 0 keeps every copy.
    #[serde(default)]
    pub keep_last_count: usize,
    /// Channels accepted by this target; empty accepts every channel.
    #[serde(default)]
    pub channels: Vec<String>,
    /// Copy only the .zip when the build produced one.
    #[serde(default)]
    pub zip_only: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StoredBuildCopy {
    pub target_id: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutputLayoutPreview {
    pub root_dir: String,
    pub group_dir: Option<String>,
    pub output_dir: String,
    pub zip_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamFileMapping {
    pub local_path: String,
    pub depot_path: String,
    pub recursive: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamFileProperty {
    pub local_path: String,
    pub attributes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamDepotConfig {
    pub id: String,
    pub enabled: bool,
    pub label: String,
    pub depot_id: String,
    pub source_target: String,
    pub content_root_override: String,
    pub file_mappings: Vec<SteamFileMapping>,
    pub file_exclusions: Vec<String>,
    pub install_script: String,
    pub file_properties: Vec<SteamFileProperty>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamConfig {
    pub enabled_in_pipeline: bool,
    pub steam_sdk_path_override: String,
    pub app_id: String,
    pub preview_only: bool,
    pub set_live_branch: String,
    pub content_root: String,
    pub build_output_path: String,
    pub local_content_server_path: String,
    pub verbose: bool,
    pub remove_steam_app_id_txt: bool,
    pub depots: Vec<SteamDepotConfig>,
}

/// Steam names its public branch `default` on the site and `public` in the Web API.
pub fn is_default_steam_branch(branch: &str) -> bool {
    let branch = branch.trim();
    branch.eq_ignore_ascii_case("default") || branch.eq_ignore_ascii_case("public")
}

impl SteamConfig {
    pub fn sdk_path<'a>(&'a self, default_sdk_path: &'a str) -> &'a str {
        let own_path = self.steam_sdk_path_override.trim();
        if own_path.is_empty() {
            default_sdk_path
        } else {
            own_path
        }
    }

    /// Steam only accepts a build on its public branch when it is set live on the Steamworks site.
    pub fn targets_default_branch(&self) -> bool {
        is_default_steam_branch(&self.set_live_branch)
    }

    /// Whether every enabled depot has its files in a folder fixed in the project.
    pub fn has_fixed_content(&self) -> bool {
        let mut enabled = self.depots.iter().filter(|depot| depot.enabled).peekable();
        enabled.peek().is_some()
            && (!self.content_root.trim().is_empty()
                || enabled.all(|depot| !depot.content_root_override.trim().is_empty()))
    }

    /// Makes the game's depots take their files from the package being sent, not from a folder fixed in the project.
    pub fn follow_package(&mut self) {
        self.content_root.clear();
        for depot in self.depots.iter_mut().filter(|depot| depot.source_target != "custom") {
            depot.content_root_override.clear();
        }
    }

    /// Branch the upload itself sets live, if any.
    pub fn auto_live_branch(&self) -> Option<&str> {
        let branch = self.set_live_branch.trim();
        (!branch.is_empty() && !self.targets_default_branch()).then_some(branch)
    }

    pub fn builds_page_url(&self) -> String {
        format!("https://partner.steamgames.com/apps/builds/{}", self.app_id.trim())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum WebhookProvider {
    #[default]
    Discord,
    Slack,
    GenericJson,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum CloudProviderKind {
    #[default]
    GoogleDrive,
    Dropbox,
    OneDrive,
    Custom,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum CloudLinkMatchScope {
    #[default]
    Exact,
    ParentFolder,
    CustomUrl,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CloudLinkInfo {
    pub provider: CloudProviderKind,
    pub provider_name: String,
    pub url: String,
    pub display_label: String,
    #[serde(default)]
    pub relative_path: Option<String>,
    #[serde(default)]
    pub match_scope: CloudLinkMatchScope,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum WebhookMessageMode {
    #[default]
    Standard,
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WebhookMessageTemplate {
    #[serde(default)]
    pub mode: WebhookMessageMode,
    #[serde(default = "default_true")]
    pub include_cloud_link: bool,
    #[serde(default)]
    pub cloud_link_override: String,
    #[serde(default)]
    pub title_template: String,
    #[serde(default)]
    pub body_template: String,
    #[serde(default = "default_true")]
    pub show_summary_fields: bool,
    #[serde(default)]
    pub enabled_fields: Vec<String>,
    #[serde(default)]
    pub footer_template: String,
}

impl Default for WebhookMessageTemplate {
    fn default() -> Self {
        Self {
            mode: WebhookMessageMode::Standard,
            include_cloud_link: true,
            cloud_link_override: String::new(),
            title_template: String::new(),
            body_template: String::new(),
            show_summary_fields: true,
            enabled_fields: Vec::new(),
            footer_template: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebhookTarget {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub provider: WebhookProvider,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub notify_on_start: bool,
    #[serde(default = "default_true")]
    pub notify_on_success: bool,
    #[serde(default = "default_true")]
    pub notify_on_failure: bool,
    #[serde(default)]
    pub notify_on_cancel: bool,
    #[serde(default)]
    pub mention: String,
    #[serde(default)]
    pub template: WebhookMessageTemplate,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct NotificationConfig {
    #[serde(default)]
    pub enabled_in_pipeline: bool,
    #[serde(default)]
    pub targets: Vec<WebhookTarget>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebhookSecretStatus {
    pub target_id: String,
    pub has_url: bool,
    pub masked_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebhookTestResult {
    pub target_id: String,
    pub ok: bool,
    pub status_code: Option<u16>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebhookPreviewField {
    pub key: String,
    pub name: String,
    pub value: String,
    pub inline: bool,
    #[serde(default)]
    pub link_url: Option<String>,
    #[serde(default)]
    pub link_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebhookMessagePreview {
    pub event_key: String,
    pub accent_rgb: u32,
    pub mention: Option<String>,
    pub title: String,
    pub body: Option<String>,
    pub fields: Vec<WebhookPreviewField>,
    pub footer: String,
    pub timestamp: String,
    pub cloud_link: Option<CloudLinkInfo>,
    pub raw_payload: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildProfile {
    pub id: String,
    pub name: String,
    pub description: String,
    #[serde(default)]
    pub profile_revision: u32,
    #[serde(default)]
    pub accent_color: ProfileAccentColor,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub signed_by: Option<String>,
    #[serde(default)]
    pub signed_at: Option<String>,
    pub uproject_path: String,
    pub engine_id_override: Option<String>,
    pub preferred_ide_id: Option<String>,
    pub git_config: GitProfileConfig,
    pub version_config: VersionConfig,
    pub unreal_config: UnrealBuildConfig,
    pub output_config: OutputConfig,
    pub steam_config: SteamConfig,
    #[serde(default)]
    pub automation: AutomationConfig,
    #[serde(default)]
    pub notification_config: NotificationConfig,
    #[serde(default)]
    pub run_config: ProjectRunConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSecrets {
    pub steam_username: String,
    pub steam_password: String,
    pub pak_sign_password: String,
    #[serde(default)]
    pub webhook_urls: std::collections::HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSecretsStatus {
    pub has_steam_username: bool,
    pub steam_username_masked: String,
    pub has_steam_password: bool,
    pub has_pak_sign_password: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSecretsInput {
    pub steam_username: Option<String>,
    pub steam_password: Option<String>,
    pub pak_sign_password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GlobalSecretsStatus {
    pub has_github_pat: bool,
    pub has_steam_publisher_key: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamSdkInfo {
    pub valid: bool,
    pub input_path: String,
    pub sdk_root: String,
    pub content_builder_path: String,
    pub steam_cmd_path: String,
    pub scripts_path: String,
    pub output_path: String,
    pub sdk_version: String,
    pub has_cached_session: bool,
    pub cached_accounts: Vec<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GlobalSettings {
    pub default_steam_sdk_path: String,
    pub custom_engines: Vec<String>,
    pub custom_ides: Vec<IdeInstallation>,
    pub default_builds_root: String,
    pub default_worktree_root: String,
    pub active_profile_id: Option<String>,
    pub author_display_name: String,
    pub compact_logs: bool,
    pub auto_scroll_logs: bool,
    pub max_history_entries: usize,
    #[serde(default)]
    pub theme: ThemeMode,
    #[serde(default)]
    pub language: AppLanguage,
    #[serde(default = "default_true")]
    pub confirm_before_exit_while_running: bool,
    #[serde(default = "default_true")]
    pub notify_on_complete: bool,
    #[serde(default)]
    pub update_channel: UpdateChannel,
    #[serde(default)]
    pub close_behavior: CloseBehavior,
    #[serde(default)]
    pub launch_on_startup: bool,
    #[serde(default)]
    pub start_in_tray: bool,
    #[serde(default = "default_true")]
    pub auto_check_updates: bool,
    #[serde(default = "default_true")]
    pub auto_download_updates: bool,
    #[serde(default = "default_true")]
    pub auto_install_on_exit: bool,
    #[serde(default)]
    pub sidebar_mode: SidebarMode,
    #[serde(default)]
    pub has_completed_welcome: bool,
    #[serde(default)]
    pub last_seen_app_version: String,
    #[serde(default)]
    pub author_role: String,
    #[serde(default = "default_true")]
    pub sign_exported_profiles: bool,
    #[serde(default)]
    pub notification_mode: NotificationMode,
    #[serde(default)]
    pub notification_sound_preset: NotificationSoundPreset,
    #[serde(default = "default_notification_volume")]
    pub notification_volume: u8,
    #[serde(default = "default_true")]
    pub notify_on_stage_complete: bool,
    #[serde(default = "default_true")]
    pub notify_on_success: bool,
    #[serde(default = "default_true")]
    pub notify_on_failure: bool,
    #[serde(default = "default_true")]
    pub notify_sound_when_focused: bool,
    #[serde(default)]
    pub notify_banner_when_focused: bool,
    #[serde(default)]
    pub engine_order: Vec<String>,
    #[serde(default)]
    pub hidden_engines: Vec<String>,
    #[serde(default)]
    pub app_accent: ProfileAccentColor,
    #[serde(default)]
    pub particles: ParticleSettings,
    #[serde(default)]
    pub appearance: AppearanceSettings,
    #[serde(default)]
    pub mcp: McpSettings,
    #[serde(default = "default_output_channels")]
    pub output_channels: Vec<String>,
    #[serde(default)]
    pub storage_targets: Vec<StorageTarget>,
    #[serde(default = "default_true")]
    pub auto_compile_cpp_on_editor_launch: bool,
    #[serde(default)]
    pub has_completed_auto_discovery: bool,
    #[serde(default)]
    pub cloud_accounts: Vec<CloudAccount>,
    #[serde(default)]
    pub google_oauth_client_id: String,
}

/// How a project's `EngineAssociation` binds it to an engine.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum ProjectEngineKind {
    /// Versioned association ("5.4") served by an Epic Launcher install.
    Launcher,
    /// Empty or GUID association: a source-built or custom engine.
    #[default]
    Source,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredUnrealProject {
    pub uproject_path: String,
    pub project_dir: String,
    pub project_name: String,
    pub display_name: String,
    pub engine_association: String,
    pub has_cpp_source: bool,
    pub matched_engine_id: Option<String>,
    pub has_repo_config: bool,
    #[serde(default)]
    pub engine_kind: ProjectEngineKind,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CppCompileProgressEvent {
    pub profile_id: String,
    pub project_name: String,
    pub phase: String,
    pub percent: u8,
    pub message: String,
    pub done: bool,
    pub ok: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct McpSettings {
    #[serde(default)]
    pub enabled: bool,
    /// Profiles whose local builds MCP clients may start without asking each time.
    #[serde(default)]
    pub trusted_run_profile_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildHistoryEntry {
    pub id: String,
    pub profile_id: String,
    pub profile_name: String,
    pub project_name: String,
    pub started_at: String,
    pub finished_at: String,
    pub duration_secs: f64,
    pub author: String,
    pub git_branch: String,
    pub git_commit: String,
    pub git_commit_subject: String,
    pub version: String,
    pub build_number: u32,
    pub engine_version: String,
    pub platform: String,
    pub configuration: String,
    pub output_path: String,
    pub zip_path: Option<String>,
    pub output_size_bytes: u64,
    pub steam_uploaded: bool,
    pub steam_app_id: Option<String>,
    pub steam_build_id: Option<String>,
    pub steam_branch: Option<String>,
    pub steam_preview: bool,
    pub stages_executed: Vec<String>,
    pub status: BuildStatus,
    pub error_message: Option<String>,
    pub log_file_path: String,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default)]
    pub maps_used: Vec<String>,
    #[serde(default)]
    pub trigger: BuildTrigger,
    #[serde(default)]
    pub config_variant: Option<String>,
    #[serde(default)]
    pub copies: Vec<StoredBuildCopy>,
    #[serde(default)]
    pub cloud_uploads: Vec<CloudUploadRecord>,
    /// Set when the build was started together with others by a single click.
    #[serde(default)]
    pub batch: Option<BuildBatchInfo>,
    /// Branch the upload was meant for. `steam_branch` is the one it is live on.
    #[serde(default)]
    pub steam_target_branch: Option<String>,
    #[serde(default)]
    pub steam_live: Option<SteamLiveStatus>,
    /// History entry of the package a run that did not compile worked with.
    #[serde(default)]
    pub source_entry_id: Option<String>,
    /// What started the run, to start it again.
    #[serde(default)]
    pub request: Option<EnqueueBuildRequest>,
}

impl BuildHistoryEntry {
    /// Whether Unreal finished and left a package, even if a later stage (cloud, Steam) failed.
    pub fn has_packaged_build(&self) -> bool {
        self.stages_executed.iter().any(|stage| stage == UNREAL_STAGE)
    }

    /// Whether the run only sent to Steam a build made earlier.
    pub fn is_steam_only(&self) -> bool {
        !self.has_packaged_build()
            && self
                .stages_executed
                .iter()
                .any(|stage| stage == STEAM_ONLY_RUN || stage == STEAM_STAGE)
    }

    /// Whether Unreal stopped halfway and may have left an unusable build in `output_path`.
    pub fn has_partial_build(&self) -> bool {
        self.status != BuildStatus::Success
            && !self.output_path.trim().is_empty()
            && !self.has_packaged_build()
            && !self.is_steam_only()
            && !self.used_finished_build()
    }

    /// Whether the run worked with a build made earlier, whose files are not its own.
    pub fn used_finished_build(&self) -> bool {
        self.source_entry_id.is_some()
            || self.request.as_ref().is_some_and(|request| request.source.is_some())
    }
}

pub const UNREAL_STAGE: &str = "Unreal Build";
pub const STEAM_STAGE: &str = "Steam Upload";
/// Recorded in place of the stages by Steam-only runs that failed before uploading.
const STEAM_ONLY_RUN: &str = "SteamOnly";

/// Where an uploaded build stands on its target branch.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SteamLiveStatus {
    Live,
    /// Steam sent a confirmation to the phone of the account.
    AwaitingConfirmation,
    /// Uploaded, but only the Steamworks site can put it on the branch.
    Manual,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredBuildFolderInfo {
    pub history_id: String,
    pub project_name: String,
    pub version: String,
    pub build_number: u32,
    pub label: String,
    pub output_path: String,
    pub zip_path: Option<String>,
    pub size_bytes: u64,
    pub pinned: bool,
    pub status: BuildStatus,
    pub finished_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskVolumeInfo {
    pub root_path: String,
    pub free_bytes: u64,
    pub total_bytes: u64,
    pub tracked_builds_bytes: u64,
    pub items: Vec<StoredBuildFolderInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtifactCleanupResult {
    pub deleted_count: usize,
    pub freed_bytes: u64,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogLineEvent {
    pub run_id: String,
    pub timestamp: String,
    pub stage: String,
    pub level: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PipelineProgressEvent {
    pub run_id: String,
    pub stage: String,
    pub stage_index: usize,
    pub total_stages: usize,
    pub percent: u8,
    pub message: String,
    pub running: bool,
    pub status: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SteamSessionState {
    SdkMissing,
    NoAccount,
    Disconnected,
    Expired,
    Connected,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamSessionStatus {
    pub state: SteamSessionState,
    pub account_masked: String,
    pub has_password: bool,
    /// The desktop Steam client signs in with this account, so every upload disconnects it.
    pub shared_with_client: bool,
    pub verified_at: Option<String>,
    /// Expiry as printed by steamcmd, present only when it warns about it.
    pub expires_at: Option<String>,
}

/// Outcome of the last sign-in of an account, kept in the vault.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct SteamSessionRecord {
    pub verified_at: Option<String>,
    pub expires_at: Option<String>,
    pub expired: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamGuardPromptEvent {
    pub run_id: String,
    pub prompt_type: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PipelineActionMode {
    FullPipeline,
    GitOnly,
    UnrealOnly,
    ZipOnly,
    SteamOnly,
    CompileCpp,
    GenerateProjectFiles,
    SteamLoginTest,
    PluginPackage,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportedProfileEnvelope {
    pub schema_version: u32,
    pub exported_at: String,
    pub app: String,
    #[serde(default)]
    pub exported_by: Option<String>,
    #[serde(default)]
    pub exported_by_role: Option<String>,
    pub note: String,
    pub required_local_secrets: Vec<String>,
    pub profile: BuildProfile,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ImportItemStatus {
    AutoFilled,
    NeedsInput,
    SecurityOmitted,
    OptionalChoice,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileImportReviewItem {
    pub id: String,
    pub category: String,
    pub status: ImportItemStatus,
    pub title_pt: String,
    pub title_en: String,
    pub detail_pt: String,
    pub detail_en: String,
    #[serde(default)]
    pub value_preview: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportWebhookPrompt {
    pub target_id: String,
    pub label: String,
    pub provider: WebhookProvider,
    pub already_configured: bool,
    #[serde(default)]
    pub masked_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileImportPreview {
    pub resolved_profile: BuildProfile,
    pub source_name: String,
    #[serde(default)]
    pub source_project_file: Option<String>,
    #[serde(default)]
    pub exported_by: Option<String>,
    #[serde(default)]
    pub exported_by_role: Option<String>,
    #[serde(default)]
    pub exported_at: Option<String>,
    #[serde(default)]
    pub matched_profile_id: Option<String>,
    #[serde(default)]
    pub matched_profile_name: Option<String>,
    pub uproject_resolution: String,
    #[serde(default)]
    pub matched_engine_label: Option<String>,
    pub uses_auto_cloud_staging: bool,
    pub needs_uproject_path: bool,
    pub needs_output_root_dir: bool,
    pub cloud_account_state: String,
    pub needs_steam_credentials: bool,
    pub has_steam_credentials_locally: bool,
    pub has_github_pat_locally: bool,
    #[serde(default)]
    pub webhook_prompts: Vec<ImportWebhookPrompt>,
    #[serde(default)]
    pub items: Vec<ProfileImportReviewItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PipelineStageCompletedEvent {
    pub run_id: String,
    pub stage: String,
    pub stage_index: usize,
    pub total_stages: usize,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleasePatchNotes {
    pub version: String,
    pub title: String,
    pub published_at: Option<String>,
    pub markdown: String,
    pub source: String,
    #[serde(default)]
    pub kind: ReleaseKind,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum ReleaseKind {
    #[default]
    Release,
    Hotfix,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VdfPreview {
    pub app_vdf_name: String,
    pub app_vdf_content: String,
    pub depot_vdfs: Vec<(String, String)>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum PreflightStatus {
    Ok,
    Warn,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreflightCheck {
    pub id: String,
    pub category: String,
    pub status: PreflightStatus,
    pub title: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreflightReport {
    pub checks: Vec<PreflightCheck>,
    pub has_errors: bool,
    pub warning_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogIssue {
    pub stage: String,
    pub level: String,
    pub text: String,
    pub occurrences: usize,
    pub first_seen_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildLogSummary {
    pub total_lines: usize,
    pub error_count: usize,
    pub warning_count: usize,
    pub errors: Vec<LogIssue>,
    pub warnings: Vec<LogIssue>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum BuildTriggerKind {
    #[default]
    Manual,
    Queue,
    Schedule,
    GitCommit,
    Mcp,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct BuildTrigger {
    pub kind: BuildTriggerKind,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub schedule_id: Option<String>,
    #[serde(default)]
    pub commit: Option<String>,
}

impl BuildTrigger {
    pub fn manual() -> Self {
        Self::default()
    }

    pub fn queue() -> Self {
        Self {
            kind: BuildTriggerKind::Queue,
            ..Self::default()
        }
    }

    pub fn mcp(client: &str) -> Self {
        Self {
            kind: BuildTriggerKind::Mcp,
            label: client.to_string(),
            ..Self::default()
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum QueuedBuildStatus {
    Pending,
    Running,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleBuildOverrides {
    #[serde(default)]
    pub branch: Option<String>,
    #[serde(default)]
    pub configuration: Option<BuildConfiguration>,
    #[serde(default)]
    pub clean_build: Option<bool>,
    #[serde(default)]
    pub create_zip: Option<bool>,
    #[serde(default)]
    pub steam_live_branch: Option<String>,
    #[serde(default)]
    pub steam_preview_only: Option<bool>,
    #[serde(default)]
    pub git_pull: Option<bool>,
    #[serde(default)]
    pub only_if_new_commits: bool,
    #[serde(default)]
    pub version: Option<VersionChoice>,
    #[serde(default)]
    pub platform: Option<String>,
    /// Ids (`SteamDepotConfig::id`) of the depots to upload, in place of the ones enabled in the project.
    #[serde(default)]
    pub steam_depot_ids: Option<Vec<String>>,
    /// Forces the Steam stage of a full pipeline on or off, whatever the project's workflow says.
    #[serde(default)]
    pub steam_upload: Option<bool>,
}

/// Everything that decides a build's version label.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BuildVersionPin {
    pub major: u32,
    pub minor: u32,
    pub patch: u32,
    pub build_number: u32,
    pub pre_release: String,
    pub version_template: String,
}

/// Links the builds started by a single click.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct BuildBatch {
    pub id: String,
    /// Set when the first build of the click is ready. Until then its version may still go to someone else.
    #[serde(default)]
    pub version: Option<BuildVersionPin>,
    #[serde(default)]
    pub name: String,
    /// 1-based position of this build.
    #[serde(default)]
    pub index: usize,
    #[serde(default)]
    pub total: usize,
    /// Every configuration and platform of the click, so their folders and archives never collide.
    #[serde(default)]
    pub configurations: Vec<BuildConfiguration>,
    #[serde(default)]
    pub platforms: Vec<String>,
    /// Commit of the first build that synced Git. The others build the same one.
    #[serde(default)]
    pub commit: Option<String>,
}

impl BuildBatch {
    pub fn info(&self) -> BuildBatchInfo {
        BuildBatchInfo {
            id: self.id.clone(),
            name: self.name.clone(),
            index: self.index,
            total: self.total,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BuildBatchInfo {
    pub id: String,
    pub name: String,
    pub index: usize,
    pub total: usize,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum BuildAction {
    #[default]
    Build,
    BuildAndSteam,
    SteamOnly,
}

impl BuildAction {
    pub fn builds(self) -> bool {
        self != BuildAction::SteamOnly
    }

    pub fn uploads(self) -> bool {
        self != BuildAction::Build
    }
}

/// A build already packaged, to be uploaded without running Unreal again.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(
    tag = "kind",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum BuildSource {
    History {
        entry_id: String,
    },
    /// A build folder or `.zip` anywhere on this machine.
    Path {
        path: String,
    },
    Drive {
        file_id: String,
        file_name: String,
        #[serde(default)]
        version: String,
        #[serde(default)]
        build_number: u32,
    },
    /// The package built earlier by the same click.
    Batch,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PackageStorage {
    Folder,
    Zip,
    Drive,
}

/// One time a package was sent to Steam.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PackageUpload {
    pub branch: Option<String>,
    pub live: Option<SteamLiveStatus>,
    pub steam_build_id: Option<String>,
    pub finished_at: String,
}

/// A build ready to be uploaded, wherever its files are.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PackagedBuild {
    pub source: BuildSource,
    pub storage: PackageStorage,
    /// Folder or `.zip` path, or the file name on Drive.
    pub location: String,
    pub version: String,
    pub build_number: u32,
    pub configuration: String,
    pub platform: String,
    pub git_branch: String,
    pub git_commit: String,
    pub git_commit_subject: String,
    pub config_variant: Option<String>,
    pub finished_at: String,
    pub size_bytes: u64,
    pub uploads: Vec<PackageUpload>,
}

/// One build of a click: what to generate, or which package to send, and where it goes.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct BuildStep {
    #[serde(default)]
    pub id: String,
    pub action: BuildAction,
    /// Empty follows the project.
    #[serde(default)]
    pub platform: String,
    /// `None` follows the project.
    #[serde(default)]
    pub configuration: Option<BuildConfiguration>,
    /// `None` follows the project. Empty uploads without setting any branch live.
    #[serde(default)]
    pub steam_branch: Option<String>,
    /// Empty follows the depots enabled in the project.
    #[serde(default)]
    pub steam_depot_ids: Vec<String>,
    /// Package of a Steam-only step. `None` is the newest one of its platform and configuration.
    #[serde(default)]
    pub source: Option<BuildSource>,
}

/// Builds that run one after the other with a single click.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct BuildSequence {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub steps: Vec<BuildStep>,
}

/// What each run button of the project does. Every button remembers its own choices.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRunConfig {
    #[serde(default)]
    pub build: Option<BuildStep>,
    #[serde(default)]
    pub build_and_steam: Option<BuildStep>,
    #[serde(default)]
    pub steam_only: Option<BuildStep>,
    #[serde(default)]
    pub sequences: Vec<BuildSequence>,
}

/// What a click did: started right away or joined the queue.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RunReceipt {
    pub queued: bool,
    #[serde(default)]
    pub run_id: Option<String>,
    #[serde(default)]
    pub batch_id: Option<String>,
    pub total: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueuedBuild {
    pub id: String,
    pub profile_id: String,
    pub profile_name: String,
    pub mode: PipelineActionMode,
    pub trigger: BuildTrigger,
    #[serde(default)]
    pub overrides: ScheduleBuildOverrides,
    pub enqueued_at: String,
    pub status: QueuedBuildStatus,
    #[serde(default)]
    pub run_id: Option<String>,
    #[serde(default)]
    pub batch: Option<BuildBatch>,
    #[serde(default)]
    pub source: Option<BuildSource>,
    /// Started by hand: runs even while the queue is paused.
    #[serde(default)]
    pub immediate: bool,
    /// Engine of a `PluginPackage`, whose `profile_id` is the plugin.
    #[serde(default)]
    pub plugin_target: Option<PluginEngineTarget>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EnqueueBuildRequest {
    pub profile_id: String,
    pub mode: PipelineActionMode,
    #[serde(default)]
    pub overrides: ScheduleBuildOverrides,
    #[serde(default)]
    pub source: Option<BuildSource>,
    /// Saved sequence of the project to run in place of `mode`.
    #[serde(default)]
    pub sequence_id: Option<String>,
    #[serde(default)]
    pub plugin_target: Option<PluginEngineTarget>,
}

impl EnqueueBuildRequest {
    pub fn new(profile_id: &str, mode: PipelineActionMode, overrides: ScheduleBuildOverrides) -> Self {
        Self {
            profile_id: profile_id.to_string(),
            mode,
            overrides,
            source: None,
            sequence_id: None,
            plugin_target: None,
        }
    }

    /// Package of a plugin for one engine.
    pub fn for_plugin(plugin_id: &str, target: PluginEngineTarget) -> Self {
        Self {
            plugin_target: Some(target),
            ..Self::new(plugin_id, PipelineActionMode::PluginPackage, ScheduleBuildOverrides::default())
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum QueueMoveDirection {
    Up,
    Down,
    Top,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BuildQueueSnapshot {
    pub items: Vec<QueuedBuild>,
    pub paused: bool,
    pub stop_on_failure: bool,
    #[serde(default)]
    pub paused_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(
    tag = "kind",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum ScheduleTrigger {
    Daily { time: String, weekdays: Vec<u8> },
    Interval { every_minutes: u32 },
    GitCommit { poll_minutes: u32 },
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleRuntimeState {
    #[serde(default)]
    pub last_triggered_at: Option<String>,
    #[serde(default)]
    pub last_polled_at: Option<String>,
    #[serde(default)]
    pub last_skipped_at: Option<String>,
    #[serde(default)]
    pub last_status_note: Option<String>,
    #[serde(default)]
    pub last_seen_commits: std::collections::HashMap<String, String>,
    #[serde(default)]
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildSchedule {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub profile_ids: Vec<String>,
    pub mode: PipelineActionMode,
    pub trigger: ScheduleTrigger,
    #[serde(default)]
    pub overrides: ScheduleBuildOverrides,
    /// Saved sequence the schedule runs in place of `mode`. Belongs to one of `profile_ids`.
    #[serde(default)]
    pub sequence_id: Option<String>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
    #[serde(default)]
    pub state: ScheduleRuntimeState,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleBranchCatalog {
    pub has_git_repo: bool,
    pub github_owner_repo: Option<String>,
    pub default_branch: Option<String>,
    pub branches: Vec<String>,
    pub profile_target_summary: Vec<String>,
    pub warning: Option<String>,
}
