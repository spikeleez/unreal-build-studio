import type { BuildTrigger, EnqueueBuildRequest } from "./automation";

export type BuildConfiguration = "Development" | "Shipping" | "DebugGame" | "Test";

export type GitSyncMode = "direct_safe" | "isolated_worktree";
export type GitTargetMode = "default_branch" | "branch" | "commit";
export type GitDirtyPolicy = "abort" | "auto_stash";
export type MapSelectionMode = "selected" | "cook_all" | "maps_only" | "ini_default";
export type OutputRetentionPolicy = "replace_previous" | "keep_last_n" | "keep_all";
export type OutputDateFormat =
  | "dd_mm_yyyy"
  | "yyyy_mm_dd"
  | "dd_mm_yyyy_compact"
  | "yyyy_mm_dd_compact";
export type OutputPlatformFormat = "unreal" | "friendly" | "os_name";
export type IdeKind = "rider" | "visualstudio" | "vscode" | "custom";
export type BuildStatus = "success" | "failed" | "cancelled";
export type ProfileAccentColor =
  | "mint"
  | "blue"
  | "titanium"
  | "purple"
  | "pink"
  | "orange"
  | "yellow"
  | "ruby";
export type ThemeMode = "light" | "dark" | "onyx";
export type AppLanguage = "pt-BR" | "en";
export type UpdateChannel = "stable" | "beta";
export type CloseBehavior = "ask" | "tray" | "exit";
export type SidebarMode = "expanded" | "compact";
export type NotificationMode =
  | "banner_and_sound"
  | "banner_only"
  | "sound_only"
  | "off";
export type NotificationSoundPreset = "chime" | "pulse" | "bell" | "synth";

export type ProjectEngineKind = "launcher" | "source";

export interface DiscoveredUnrealProject {
  uprojectPath: string;
  projectDir: string;
  projectName: string;
  displayName: string;
  engineAssociation: string;
  hasCppSource: boolean;
  matchedEngineId: string | null;
  hasRepoConfig: boolean;
  engineKind: ProjectEngineKind;
}

export interface ProfilesRemoval {
  /** What is left. Never empty: a blank profile takes the place of the last project. */
  profiles: BuildProfile[];
  errors: string[];
}

export interface CppCompileProgressEvent {
  profileId: string;
  projectName: string;
  phase: string;
  percent: number;
  message: string;
  done: boolean;
  ok: boolean;
  error: string | null;
}

export interface EngineInstallation {
  id: string;
  name: string;
  version: string;
  majorVersion: number;
  minorVersion: number;
  patchVersion: number;
  changelist: number;
  branchName: string;
  installDir: string;
  source: "registry" | "launcher" | "custom";
  isValid: boolean;
  /** Installed by the Epic Games Launcher, not compiled from the source code. */
  isLauncher: boolean;
  /** Platforms this installation can compile games for. */
  gamePlatforms: string[];
}

export interface IdeInstallation {
  id: string;
  name: string;
  kind: IdeKind;
  executablePath: string;
  argsTemplate: string;
  detected: boolean;
}

export interface UnrealTargetInfo {
  name: string;
  targetType: string;
}

export interface DiscoveredMap {
  name: string;
  packagePath: string;
  diskPath: string;
  pluginName: string | null;
  isDefaultGameMap: boolean;
  isEditorStartupMap: boolean;
}

export interface ProjectInspection {
  uprojectPath: string;
  projectDir: string;
  projectName: string;
  displayName: string;
  engineAssociation: string;
  hasCppSource: boolean;
  targets: UnrealTargetInfo[];
  maps: DiscoveredMap[];
  iniProjectVersion: string;
  slnPath: string | null;
  gitRepoRoot: string | null;
  thumbnailDataUrl?: string | null;
  configVariants?: ConfigVariant[];
}

export type ConfigOverrideOperation = "set" | "add_unique" | "add" | "remove" | "clear";

export interface ConfigOverrideChange {
  section: string;
  key: string;
  operation: ConfigOverrideOperation;
  value: string;
  affectedEntries: number;
  applied: boolean;
}

export interface ConfigVariantFile {
  sourceRelativePath: string;
  targetRelativePath: string;
  overlayKind: string;
}

export interface ConfigVariant {
  name: string;
  displayName: string;
  description: string;
  rootDir: string;
  files: ConfigVariantFile[];
  ignoredFiles: string[];
}

export interface ConfigVariantFilePreview {
  targetRelativePath: string;
  targetExists: boolean;
  mergedContent: string;
  changes: ConfigOverrideChange[];
  warnings: string[];
}

export interface HubProjectQuickInfo {
  uprojectPath: string;
  projectDir: string;
  projectName: string;
  displayName: string;
  engineAssociation: string;
  hasCppSource: boolean;
  targets: UnrealTargetInfo[];
  iniProjectVersion: string;
  slnPath: string | null;
  gitRepoRoot: string | null;
  gitBranch: string;
  gitDefaultBranch?: string;
  gitDirty: boolean;
  githubOwnerRepo: string | null;
  thumbnailDataUrl?: string | null;
  hasRepoConfig?: boolean;
  repoConfigPath?: string | null;
}

export interface ProjectRepoPreset {
  unrealConfig?: UnrealBuildConfig | null;
  steamSetLiveBranch?: string | null;
  steamPreviewOnly?: boolean | null;
}

export interface ProjectRepoConfig {
  schemaVersion: number;
  projectName: string;
  engineAssociation: string;
  updatedAt: string;
  presets: Record<string, ProjectRepoPreset>;
  gitConfig: GitProfileConfig;
  versionConfig: VersionConfig;
  unrealConfig: UnrealBuildConfig;
  outputConfig: OutputConfig;
  steamConfig: SteamConfig;
  automation: AutomationConfig;
  notificationConfig: NotificationConfig;
}

export interface ProjectRepoConfigStatus {
  found: boolean;
  configPath: string | null;
  fileName: string;
  hasLocalOverrides: boolean;
  config: ProjectRepoConfig | null;
  availablePresets: string[];
  error: string | null;
}

export interface GitBranchInfo {
  name: string;
  fullName: string;
  isRemote: boolean;
  isCurrent: boolean;
  lastCommitHash: string;
  lastCommitShort: string;
  lastCommitSubject: string;
  lastCommitAuthor: string;
  lastCommitDate: string;
  ahead?: number;
  behind?: number;
  hasRemote?: boolean;
}

export interface GitSubmoduleSyncResult {
  hasSubmodules: boolean;
  totalSubmodules: number;
  updatedCount: number;
  repairedPaths: string[];
  usedHttpsFallback: boolean;
  status: GitRepoStatus;
}

export interface GitWorktreeInfo {
  path: string;
  branch: string;
  head: string;
  isMain: boolean;
}

export interface GitRepoStatus {
  isGitRepo: boolean;
  repoRoot: string;
  remoteUrl: string | null;
  githubOwnerRepo: string | null;
  currentBranch: string | null;
  currentCommit: string | null;
  currentShortCommit: string | null;
  defaultBranch: string;
  isDirty: boolean;
  dirtyFilesCount: number;
  dirtySummary: string[];
  ahead: number;
  behind: number;
  branches: GitBranchInfo[];
  tags: string[];
  worktrees: GitWorktreeInfo[];
  hasSubmodules?: boolean;
  submoduleWarning?: string | null;
}

export interface GitBranchesSnapshot {
  isGitRepo: boolean;
  repoRoot: string;
  currentBranch: string | null;
  branches: GitBranchInfo[];
}

export interface GitCommitInfo {
  hash: string;
  shortHash: string;
  subject: string;
  authorName: string;
  authorEmail: string;
  dateIso: string;
  refs: string[];
}

export interface GitHubPrInfo {
  number: number;
  title: string;
  headRef: string;
  baseRef: string;
  author: string;
  updatedAt: string;
  url: string;
}

export interface GitHubRepoSummary {
  fullName: string;
  defaultBranch: string;
  htmlUrl: string;
  isPrivate: boolean;
  openPrs: GitHubPrInfo[];
  latestReleaseTag: string | null;
}

/** Separate folder of a project while a branch that is not open in the working copy is built. */
export interface BuildCopyStatus {
  path: string;
  exists: boolean;
  /** Disk space that deleting it gives back. */
  sizeBytes: number;
}

export interface ClearedCopies {
  removed: number;
  freedBytes: number;
  /** Copies left alone because someone may have worked in them. */
  keptPaths: string[];
}

export interface GitProfileConfig {
  enabledInPipeline: boolean;
  /** "direct_safe" builds the open branch in place and any other one in the build copy. */
  syncMode: GitSyncMode;
  worktreePath: string;
  /** Leaves the build copy on disk, to compile only what changed next time. */
  keepBuildCopy?: boolean;
  /** Builds whichever branch is open, ignoring the target below. */
  followCheckout?: boolean;
  targetMode: GitTargetMode;
  targetBranch: string;
  targetCommit: string | null;
  autoPull: boolean;
  dirtyPolicy: GitDirtyPolicy;
  restoreBranchAfterBuild: boolean;
  lfsPull?: boolean;
  tagOnSuccess?: boolean;
  tagPattern?: string;
  pushTag?: boolean;
}

export type HookStage =
  | "before_git"
  | "after_git"
  | "before_unreal"
  | "after_unreal"
  | "after_zip"
  | "before_steam"
  | "after_steam"
  | "on_success"
  | "on_failure";

export interface PipelineHook {
  id: string;
  enabled: boolean;
  label: string;
  stage: HookStage;
  command: string;
  workingDir: string;
  continueOnError: boolean;
}

export interface EnvironmentVariable {
  key: string;
  value: string;
  enabled: boolean;
}

export interface AutomationConfig {
  hooks: PipelineHook[];
  environment: EnvironmentVariable[];
  runPreflight: boolean;
}

export type PreflightStatus = "ok" | "warn" | "error";

export interface PreflightCheck {
  id: string;
  category: string;
  status: PreflightStatus;
  title: string;
  detail: string;
}

export interface PreflightReport {
  checks: PreflightCheck[];
  hasErrors: boolean;
  warningCount: number;
}

export interface LogIssue {
  stage: string;
  level: string;
  text: string;
  occurrences: number;
  firstSeenAt: string;
}

export interface BuildLogSummary {
  totalLines: number;
  errorCount: number;
  warningCount: number;
  errors: LogIssue[];
  warnings: LogIssue[];
}

export type SmartIncrementMode =
  | "build_only"
  | "auto_patch"
  | "auto_minor"
  | "auto_major"
  | "manual";

export interface VersionLedger {
  lastBuildNumber: number;
  lastVersion: string;
  lastMajor: number;
  lastMinor: number;
  lastPatch: number;
  lastBuildStatus?: BuildStatus | null;
  lastCommitSha: string;
  lastAuthor: string;
  lastBuildAtIso: string;
  lastPlatform: string;
  lastConfiguration: string;
  lastSteamBuildId?: string | null;
  nextSuggestedBuildNumber: number;
  nextSuggestedVersion: string;
}

export interface VersionConfig {
  major: number;
  minor: number;
  patch: number;
  buildNumber: number;
  preRelease: string;
  autoIncrementBuild: boolean;
  syncToDefaultGameIni: boolean;
  versionTemplate: string;
  steamDescTemplate: string;
  releaseNotes?: string;
  smartIncrementMode?: SmartIncrementMode;
  skipFailedBuilds?: boolean;
  versionLedger?: VersionLedger | null;
}

export interface UnrealBuildConfig {
  enabledInPipeline: boolean;
  platform: string;
  configuration: BuildConfiguration;
  configurations?: BuildConfiguration[];
  targetName: string;
  distribution: boolean;
  buildServerAlso: boolean;
  serverPlatform: string;
  serverConfiguration: BuildConfiguration;
  serverTargetName: string;
  mapSelectionMode: MapSelectionMode;
  selectedMaps: string[];
  stepBuild: boolean;
  stepCook: boolean;
  stepStage: boolean;
  stepPackage: boolean;
  stepArchive: boolean;
  pak: boolean;
  iostore: boolean;
  compressed: boolean;
  makeBinaryConfig: boolean;
  prereqs: boolean;
  noBootstrapExe: boolean;
  crashReporter: boolean;
  clean: boolean;
  incrementalCook: boolean;
  iterativeDeploy: boolean;
  noCleanStage: boolean;
  fastCook: boolean;
  noDebugInfo: boolean;
  separateDebugInfo: boolean;
  mapFile: boolean;
  skipCookingEditorContent: boolean;
  ignoreCookErrors: boolean;
  ignoreLightMapErrors: boolean;
  cookPartialGc: boolean;
  noxge: boolean;
  unattended: boolean;
  utf8Output: boolean;
  zenStore: boolean;
  culturesToCook: string;
  i18nPreset: string;
  signPakKeyFile: string;
  packageEncryptionKeyFile: string;
  cmdline: string;
  ubtArgs: string;
  additionalBuildOptions: string;
  additionalCookerOptions: string;
  additionalPakOptions: string;
  configVariant: string;
}

export type OutputDestinationMode = "manual" | "google_drive";

export type CloudAuthKind = "google_oauth" | "google_service_account";

export interface CloudAccount {
  id: string;
  provider: CloudProviderKind;
  authKind: CloudAuthKind;
  label: string;
  email: string;
  quotaUsedBytes?: number | null;
  quotaLimitBytes?: number | null;
  sharedDrivesCount: number;
  connectedAt: string;
  lastVerifiedAt?: string | null;
}

export interface CloudDriveRoot {
  id: string;
  name: string;
  isSharedDrive: boolean;
}

export interface CloudRemoteFolder {
  id: string;
  name: string;
  driveId?: string | null;
  webViewLink?: string | null;
}

export interface CloudFolderBreadcrumb {
  id: string;
  name: string;
}

export interface CloudUploadTarget {
  mode: OutputDestinationMode;
  accountId: string;
  driveId: string;
  driveName: string;
  isSharedDrive: boolean;
  folderId: string;
  folderName: string;
  folderPathLabel: string;
  folderBreadcrumbs?: CloudFolderBreadcrumb[];
  deleteLocalAfterUpload: boolean;
  shareAnyoneWithLink: boolean;
}

export interface CloudUploadRecord {
  provider: CloudProviderKind;
  accountLabel: string;
  driveName: string;
  isSharedDrive: boolean;
  fileId: string;
  fileName: string;
  webViewLink: string;
  sizeBytes: number;
}

export interface OutputConfig {
  outputRootDir: string;
  folderNamePattern: string;
  retentionPolicy: OutputRetentionPolicy;
  keepLastCount: number;
  createZip: boolean;
  deleteFolderAfterZip?: boolean;
  zipNamePattern: string;
  zipOutputDir: string;
  organizeBuilds?: boolean;
  organizationPattern?: string;
  dateFormat?: OutputDateFormat;
  platformFormat?: OutputPlatformFormat;
  channel?: string;
  storageTargetIds?: string[];
  cloudTarget?: CloudUploadTarget;
}

export type StorageTargetKind = "local_disk" | "synced_folder";
export type SyncProvider = "dropbox" | "google_drive" | "one_drive";

export interface StorageTarget {
  id: string;
  label: string;
  kind: StorageTargetKind;
  provider: SyncProvider | null;
  rootPath: string;
  enabled: boolean;
  keepLastCount: number;
  channels: string[];
  zipOnly: boolean;
}

export interface DetectedSyncFolder {
  provider: SyncProvider;
  label: string;
  rootPath: string;
}

export interface StoredBuildCopy {
  targetId: string;
  path: string;
}

export interface OutputPreset {
  id: string;
  namePt: string;
  nameEn: string;
  descriptionPt: string;
  descriptionEn: string;
  organizeBuilds: boolean;
  organizationPattern: string;
  folderNamePattern: string;
  zipNamePattern: string;
}

export const DEFAULT_OUTPUT_CHANNELS = ["steam", "internal", "qa", "release"];

export interface OutputLayoutPreview {
  rootDir: string;
  groupDir: string | null;
  outputDir: string;
  zipPath: string;
}

export interface SteamFileMapping {
  localPath: string;
  depotPath: string;
  recursive: boolean;
}

export interface SteamFileProperty {
  localPath: string;
  attributes: string;
}

export interface SteamDepotConfig {
  id: string;
  enabled: boolean;
  label: string;
  depotId: string;
  sourceTarget: "client" | "server" | "custom";
  contentRootOverride: string;
  fileMappings: SteamFileMapping[];
  fileExclusions: string[];
  installScript: string;
  fileProperties: SteamFileProperty[];
}

export interface SteamConfig {
  enabledInPipeline: boolean;
  steamSdkPathOverride: string;
  appId: string;
  previewOnly: boolean;
  setLiveBranch: string;
  contentRoot: string;
  buildOutputPath: string;
  localContentServerPath: string;
  verbose: boolean;
  removeSteamAppIdTxt: boolean;
  depots: SteamDepotConfig[];
}

export type WebhookProvider = "discord" | "slack" | "generic_json";

export type CloudProviderKind = "google_drive" | "dropbox" | "one_drive" | "custom";

export type CloudLinkMatchScope = "exact" | "parent_folder" | "custom_url";

export interface CloudLinkInfo {
  provider: CloudProviderKind;
  providerName: string;
  url: string;
  displayLabel: string;
  relativePath?: string | null;
  matchScope: CloudLinkMatchScope;
}

export type WebhookMessageMode = "standard" | "custom";

export type WebhookPreviewEvent = "started" | "succeeded" | "failed" | "cancelled" | "test";

export interface WebhookMessageTemplate {
  mode: WebhookMessageMode;
  includeCloudLink: boolean;
  cloudLinkOverride: string;
  titleTemplate: string;
  bodyTemplate: string;
  showSummaryFields: boolean;
  enabledFields: string[];
  footerTemplate: string;
}

export interface WebhookTarget {
  id: string;
  label: string;
  provider: WebhookProvider;
  enabled: boolean;
  notifyOnStart: boolean;
  notifyOnSuccess: boolean;
  notifyOnFailure: boolean;
  notifyOnCancel: boolean;
  mention: string;
  template?: WebhookMessageTemplate;
}

export interface NotificationConfig {
  enabledInPipeline: boolean;
  targets: WebhookTarget[];
}

export interface WebhookSecretStatus {
  targetId: string;
  hasUrl: boolean;
  maskedUrl: string;
}

export interface WebhookTestResult {
  targetId: string;
  ok: boolean;
  statusCode: number | null;
  message: string;
}

export interface WebhookPreviewField {
  key: string;
  name: string;
  value: string;
  inline: boolean;
  linkUrl?: string | null;
  linkLabel?: string | null;
}

export interface WebhookMessagePreview {
  eventKey: string;
  accentRgb: number;
  mention: string | null;
  title: string;
  body: string | null;
  fields: WebhookPreviewField[];
  footer: string;
  timestamp: string;
  cloudLink: CloudLinkInfo | null;
  rawPayload: Record<string, unknown>;
}

export type BuildAction = "build" | "build_and_steam" | "steam_only";

/** A build already packaged, to be uploaded without running Unreal again. */
export type BuildSource =
  | { kind: "history"; entryId: string }
  | { kind: "path"; path: string }
  | { kind: "drive"; fileId: string; fileName: string; version: string; buildNumber: number }
  | { kind: "batch" };

/** One build of a click: what to generate, or which package to send, and where it goes. */
export interface BuildStep {
  id: string;
  action: BuildAction;
  /** Empty follows the project. */
  platform: string;
  /** Null follows the project. */
  configuration: BuildConfiguration | null;
  /** Null follows the project. Empty uploads without setting any branch live. */
  steamBranch: string | null;
  /** Ids of the depots to upload. Empty follows the ones enabled in the project. */
  steamDepotIds: string[];
  /** Package of a Steam-only step. Null is the newest one of its platform and configuration. */
  source: BuildSource | null;
}

/** Builds that run one after the other with a single click. */
export interface BuildSequence {
  id: string;
  name: string;
  steps: BuildStep[];
}

/** What each run button of the project does. Every button remembers its own choices. */
export interface ProjectRunConfig {
  build: BuildStep | null;
  buildAndSteam: BuildStep | null;
  steamOnly: BuildStep | null;
  sequences: BuildSequence[];
}

export interface BuildProfile {
  id: string;
  name: string;
  description: string;
  profileRevision?: number;
  accentColor?: ProfileAccentColor;
  createdAt: string;
  updatedAt: string;
  signedBy?: string | null;
  signedAt?: string | null;
  uprojectPath: string;
  engineIdOverride: string | null;
  preferredIdeId: string | null;
  gitConfig: GitProfileConfig;
  versionConfig: VersionConfig;
  unrealConfig: UnrealBuildConfig;
  outputConfig: OutputConfig;
  steamConfig: SteamConfig;
  automation?: AutomationConfig;
  notificationConfig: NotificationConfig;
  runConfig?: ProjectRunConfig;
}

export interface ProfileSecretsStatus {
  hasSteamUsername: boolean;
  steamUsernameMasked: string;
  hasSteamPassword: boolean;
  hasPakSignPassword: boolean;
}

export interface ProfileSecretsInput {
  steamUsername?: string | null;
  steamPassword?: string | null;
  pakSignPassword?: string | null;
}

export interface GlobalSecretsStatus {
  hasGithubPat: boolean;
  hasSteamPublisherKey: boolean;
}

export interface SteamSdkInfo {
  valid: boolean;
  inputPath: string;
  sdkRoot: string;
  contentBuilderPath: string;
  steamCmdPath: string;
  scriptsPath: string;
  outputPath: string;
  sdkVersion: string;
  hasCachedSession: boolean;
  cachedAccounts: string[];
  error: string | null;
}

export interface TrayProfileSummary {
  id: string;
  name: string;
  accentColor: ProfileAccentColor;
  configuration: BuildConfiguration;
  engineLabel: string;
  steamBranchLabel: string;
  buildNumber: number;
}

export interface TraySnapshot {
  theme: ThemeMode;
  language?: AppLanguage;
  accentColor: ProfileAccentColor;
  isRunning: boolean;
  canRunActions: boolean;
  canUploadSteam: boolean;
  stage: string;
  stageIndex: number;
  totalStages: number;
  percent: number;
  elapsedSecs: number;
  message: string;
  lastError: string | null;
  lastErrorStage: string | null;
  activeProfile: TrayProfileSummary | null;
  profiles: TrayProfileSummary[];
  latestBuildNumber: number | null;
  /** Newest finished build, the one "Só Steam" sends. */
  readyBuildVersion: string | null;
  latestBuildStatus: BuildStatus | null;
  steamStageDone: boolean;
  activeRunMode: PipelineActionMode | null;
}

export interface TrayOpenedEvent {
  pinned: boolean;
}

export interface TrayNotificationPayload {
  kind: "success" | "failed" | "cancelled";
  title: string;
  subtitle: string;
  body: string;
  screenTarget: string;
  theme: ThemeMode;
  language?: AppLanguage;
  accentColor: ProfileAccentColor;
}

export type TextSize = "small" | "default" | "large" | "extra_large";

export type MotionLevel = "system" | "off" | "subtle" | "standard" | "expressive";

export type LayoutDensity = "compact" | "elegant" | "spacious";

export interface AppearanceSettings {
  uiScalePercent: number;
  textSize: TextSize;
  motionLevel: MotionLevel;
  layoutDensity?: LayoutDensity;
  fontFamily?: string;
}

export interface GlobalSettings {
  defaultSteamSdkPath: string;
  customEngines: string[];
  customIdes: IdeInstallation[];
  defaultBuildsRoot: string;
  defaultWorktreeRoot: string;
  activeProfileId: string | null;
  authorDisplayName: string;
  compactLogs: boolean;
  autoScrollLogs: boolean;
  maxHistoryEntries: number;
  theme?: ThemeMode;
  language?: AppLanguage;
  confirmBeforeExitWhileRunning?: boolean;
  notifyOnComplete?: boolean;
  updateChannel?: UpdateChannel;
  closeBehavior?: CloseBehavior;
  launchOnStartup?: boolean;
  startInTray?: boolean;
  autoCheckUpdates?: boolean;
  autoDownloadUpdates?: boolean;
  autoInstallOnExit?: boolean;
  sidebarMode?: SidebarMode;
  hasCompletedWelcome?: boolean;
  lastSeenAppVersion?: string;
  authorRole?: string;
  signExportedProfiles?: boolean;
  notificationMode?: NotificationMode;
  notificationSoundPreset?: NotificationSoundPreset;
  notificationVolume?: number;
  notifyOnStageComplete?: boolean;
  notifyOnSuccess?: boolean;
  notifyOnFailure?: boolean;
  notifySoundWhenFocused?: boolean;
  notifyBannerWhenFocused?: boolean;
  engineOrder?: string[];
  hiddenEngines?: string[];
  appAccent?: ProfileAccentColor;
  particles?: ParticleSettings;
  appearance?: AppearanceSettings;
  mcp?: McpSettings;
  outputChannels?: string[];
  storageTargets?: StorageTarget[];
  autoCompileCppOnEditorLaunch?: boolean;
  hasCompletedAutoDiscovery?: boolean;
  cloudAccounts?: CloudAccount[];
  googleOauthClientId?: string;
}

export type ParticleColorMode = "solid" | "rainbow";

export type ParticleStyle = "echo" | "magnet" | "ripples" | "swirl";

/** Everything but `spacing` (pixels) is a percentage. */
export interface ParticleSettings {
  enabled: boolean;
  colorMode: ParticleColorMode;
  color: string;
  colorSpeed: number;
  opacity: number;
  spacing: number;
  size: number;
  style: ParticleStyle;
  radius: number;
  force: number;
  waveStrength: number;
  waveSpeed: number;
  persistence: number;
  clickWave: boolean;
}

export interface McpSettings {
  enabled: boolean;
  trustedRunProfileIds?: string[];
}

export type AppUpdatePhase =
  | "idle"
  | "checking"
  | "available"
  | "downloading"
  | "ready"
  | "installing"
  | "upToDate"
  | "unconfigured"
  | "error";

export interface AppUpdaterSnapshot {
  currentVersion: string;
  updaterConfigured: boolean;
  repoUrl: string;
  channel: UpdateChannel;
  phase: AppUpdatePhase;
  availableVersion: string | null;
  releaseNotes: string | null;
  releaseDate: string | null;
  progressPercent: number;
  downloadedBytes: number;
  totalBytes: number | null;
  message: string | null;
  lastCheckedAt: string | null;
  isPrerelease: boolean;
  isHotfix?: boolean;
}

/** Whether an uploaded build is already on the Steam branch it was sent to. */
export type SteamLiveStatus = "live" | "awaiting_confirmation" | "manual" | "failed";

/** Position of a build in the click that started it. `index` starts at 1. */
export interface BuildBatchInfo {
  id: string;
  name: string;
  index: number;
  total: number;
}

export interface BuildHistoryEntry {
  id: string;
  profileId: string;
  profileName: string;
  projectName: string;
  startedAt: string;
  finishedAt: string;
  durationSecs: number;
  author: string;
  gitBranch: string;
  gitCommit: string;
  gitCommitSubject: string;
  version: string;
  buildNumber: number;
  engineVersion: string;
  platform: string;
  configuration: string;
  outputPath: string;
  zipPath: string | null;
  outputSizeBytes: number;
  steamUploaded: boolean;
  steamAppId: string | null;
  steamBuildId: string | null;
  steamBranch: string | null;
  steamPreview: boolean;
  stagesExecuted: string[];
  status: BuildStatus;
  errorMessage: string | null;
  logFilePath: string;
  pinned?: boolean;
  mapsUsed?: string[];
  trigger?: BuildTrigger;
  configVariant?: string | null;
  copies?: StoredBuildCopy[];
  cloudUploads?: CloudUploadRecord[];
  batch?: BuildBatchInfo | null;
  /** Branch the upload was meant for. `steamBranch` is set only once the build is live there. */
  steamTargetBranch?: string | null;
  steamLive?: SteamLiveStatus | null;
  /** Entry of the build this run uploaded, when it did not generate one. */
  sourceEntryId?: string | null;
  /** What started the run, to start it again. */
  request?: EnqueueBuildRequest | null;
}

export type PackageStorage = "folder" | "zip" | "drive";

/** One time a package was sent to Steam. */
export interface PackageUpload {
  branch: string | null;
  live: SteamLiveStatus | null;
  steamBuildId: string | null;
  finishedAt: string;
}

/** A build ready to be uploaded, wherever its files are. */
export interface PackagedBuild {
  source: BuildSource;
  storage: PackageStorage;
  location: string;
  version: string;
  buildNumber: number;
  configuration: string;
  platform: string;
  gitBranch: string;
  gitCommit: string;
  gitCommitSubject: string;
  configVariant: string | null;
  finishedAt: string;
  sizeBytes: number;
  uploads: PackageUpload[];
}

export interface StoredBuildFolderInfo {
  historyId: string;
  projectName: string;
  version: string;
  buildNumber: number;
  label: string;
  outputPath: string;
  zipPath: string | null;
  sizeBytes: number;
  pinned: boolean;
  status: BuildStatus;
  finishedAt: string;
}

export interface DiskVolumeInfo {
  rootPath: string;
  freeBytes: number;
  totalBytes: number;
  trackedBuildsBytes: number;
  items: StoredBuildFolderInfo[];
}

export interface ArtifactCleanupResult {
  deletedCount: number;
  freedBytes: number;
  errors: string[];
}

export interface LogLineEvent {
  runId: string;
  timestamp: string;
  stage: string;
  level: "info" | "warn" | "error" | "stage" | "cmd" | "success";
  text: string;
}

export interface PipelineProgressEvent {
  runId: string;
  stage: string;
  stageIndex: number;
  totalStages: number;
  percent: number;
  message: string;
  running: boolean;
  status?: "running" | "success" | "failed" | "cancelled";
}

export type SteamSessionState =
  | "sdk_missing"
  | "no_account"
  | "disconnected"
  | "expired"
  | "connected";

export interface SteamSessionStatus {
  state: SteamSessionState;
  accountMasked: string;
  hasPassword: boolean;
  sharedWithClient: boolean;
  verifiedAt: string | null;
  expiresAt: string | null;
}

export interface SteamGuardPromptEvent {
  runId: string;
  promptType: "code" | "mobile_confirm" | "password";
  message: string;
}

export type PipelineActionMode =
  | "full_pipeline"
  | "git_only"
  | "unreal_only"
  | "zip_only"
  | "steam_only"
  | "compile_cpp"
  | "generate_project_files"
  | "steam_login_test"
  | "plugin_package";

export interface VdfPreview {
  appVdfName: string;
  appVdfContent: string;
  depotVdfs: [string, string][];
}

export type ImportItemStatus =
  | "auto_filled"
  | "needs_input"
  | "security_omitted"
  | "optional_choice";

export interface ProfileImportReviewItem {
  id: string;
  category: string;
  status: ImportItemStatus;
  titlePt: string;
  titleEn: string;
  detailPt: string;
  detailEn: string;
  valuePreview?: string | null;
}

export interface ImportWebhookPrompt {
  targetId: string;
  label: string;
  provider: WebhookProvider;
  alreadyConfigured: boolean;
  maskedUrl?: string | null;
}

export interface ProfileImportPreview {
  resolvedProfile: BuildProfile;
  sourceName: string;
  sourceProjectFile?: string | null;
  exportedBy?: string | null;
  exportedByRole?: string | null;
  exportedAt?: string | null;
  matchedProfileId?: string | null;
  matchedProfileName?: string | null;
  uprojectResolution: string;
  matchedEngineLabel?: string | null;
  usesAutoCloudStaging: boolean;
  needsUprojectPath: boolean;
  needsOutputRootDir: boolean;
  cloudAccountState: string;
  needsSteamCredentials: boolean;
  hasSteamCredentialsLocally: boolean;
  hasGithubPatLocally: boolean;
  webhookPrompts: ImportWebhookPrompt[];
  items: ProfileImportReviewItem[];
}

export interface PipelineStageCompletedEvent {
  runId: string;
  stage: string;
  stageIndex: number;
  totalStages: number;
  message: string;
}

export type ReleaseKind = "release" | "hotfix";

export interface ReleasePatchNotes {
  version: string;
  title: string;
  publishedAt: string | null;
  markdown: string;
  source: "github" | "bundled" | string;
  kind?: ReleaseKind;
}
