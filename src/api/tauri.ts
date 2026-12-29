import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import type {
  AppUpdaterSnapshot,
  ArtifactCleanupResult,
  BuildCopyStatus,
  BuildHistoryEntry,
  BuildLogSummary,
  BuildProfile,
  BuildSource,
  ClearedCopies,
  CloudAccount,
  CloudDriveRoot,
  CloudFolderBreadcrumb,
  CloudLinkInfo,
  CloudRemoteFolder,
  ConfigVariant,
  ConfigVariantFilePreview,
  DiscoveredUnrealProject,
  DiskVolumeInfo,
  EngineInstallation,
  GitBranchesSnapshot,
  GitCommitInfo,
  GitHubRepoSummary,
  GitRepoStatus,
  GitSubmoduleSyncResult,
  GlobalSecretsStatus,
  GlobalSettings,
  HubProjectQuickInfo,
  IdeInstallation,
  OutputLayoutPreview,
  OutputPreset,
  DetectedSyncFolder,
  PipelineActionMode,
  PreflightReport,
  ProfileImportPreview,
  ProfileSecretsInput,
  ProfileSecretsStatus,
  ProfilesRemoval,
  ProjectInspection,
  ProjectRepoConfigStatus,
  ReleasePatchNotes,
  TrayNotificationPayload,
  TraySnapshot,
  SteamSdkInfo,
  SteamSessionStatus,
  VdfPreview,
  WebhookMessagePreview,
  WebhookPreviewEvent,
  WebhookSecretStatus,
  WebhookTarget,
  WebhookTestResult,
} from "../types/models";
import type { ScheduleBuildOverrides } from "../types/automation";

export interface AppUpdateStatus {
  currentVersion: string;
  updaterConfigured: boolean;
  repoUrl: string;
}

export interface RescanResult {
  engines: EngineInstallation[];
  ides: IdeInstallation[];
}

export const api = {
  getGlobalSettings: () => invoke<GlobalSettings>("get_global_settings"),
  saveGlobalSettings: (settings: GlobalSettings) =>
    invoke<GlobalSettings>("save_global_settings", { settings }),

  getGlobalSecretsStatus: () => invoke<GlobalSecretsStatus>("get_global_secrets_status"),
  setGithubPat: (pat: string) => invoke<GlobalSecretsStatus>("set_github_pat", { pat }),
  /** Steam must confirm that the key covers the app before it is saved. An empty key removes it. */
  setSteamPublisherKey: (key: string, appId: string) =>
    invoke<GlobalSecretsStatus>("set_steam_publisher_key", { key, appId }),

  getProfileSecretsStatus: (profileId: string) =>
    invoke<ProfileSecretsStatus>("get_profile_secrets_status", { profileId }),
  updateProfileSecrets: (profileId: string, input: ProfileSecretsInput) =>
    invoke<ProfileSecretsStatus>("update_profile_secrets", { profileId, input }),

  getWebhookSecretsStatus: (profileId: string, targetIds: string[]) =>
    invoke<WebhookSecretStatus[]>("get_webhook_secrets_status", { profileId, targetIds }),
  setWebhookUrl: (profileId: string, targetId: string, url: string) =>
    invoke<WebhookSecretStatus>("set_webhook_url", { profileId, targetId, url }),
  inspectCloudLink: (profile: BuildProfile, customOverride?: string | null) =>
    invoke<CloudLinkInfo | null>("inspect_cloud_link", {
      profile,
      customOverride: customOverride ?? null,
    }),
  previewWebhookMessage: (
    profile: BuildProfile,
    target: WebhookTarget,
    event: WebhookPreviewEvent
  ) =>
    invoke<WebhookMessagePreview>("preview_webhook_message", {
      profile,
      target,
      event,
    }),
  testWebhook: (
    profile: BuildProfile,
    targetId: string,
    previewEvent?: WebhookPreviewEvent
  ) =>
    invoke<WebhookTestResult>("test_webhook", {
      profile,
      targetId,
      previewEvent: previewEvent ?? null,
    }),

  discoverEngines: () => invoke<EngineInstallation[]>("discover_engines"),
  discoverIdes: () => invoke<IdeInstallation[]>("discover_ides"),
  discoverUnrealProjects: (extraRoots: string[] = []) =>
    invoke<DiscoveredUnrealProject[]>("discover_unreal_projects", { extraRoots }),
  listSystemFonts: () => invoke<string[]>("list_system_fonts"),
  connectGoogleDriveOAuth: (label: string, clientId: string, clientSecret: string) =>
    invoke<CloudAccount>("connect_google_drive_oauth", { label, clientId, clientSecret }),
  connectGoogleDriveServiceAccount: (label: string, rawJson: string) =>
    invoke<CloudAccount>("connect_google_drive_service_account", { label, rawJson }),
  testCloudAccount: (accountId: string) =>
    invoke<CloudAccount>("test_cloud_account", { accountId }),
  removeCloudAccount: (accountId: string) =>
    invoke<GlobalSettings>("remove_cloud_account", { accountId }),
  listCloudDrives: (accountId: string) =>
    invoke<CloudDriveRoot[]>("list_cloud_drives", { accountId }),
  listCloudFolders: (accountId: string, driveId: string | null, parentFolderId: string) =>
    invoke<CloudRemoteFolder[]>("list_cloud_folders", {
      accountId,
      driveId,
      parentFolderId,
    }),
  createCloudFolder: (
    accountId: string,
    driveId: string | null,
    parentFolderId: string,
    name: string
  ) =>
    invoke<CloudRemoteFolder>("create_cloud_folder", {
      accountId,
      driveId,
      parentFolderId,
      name,
    }),
  resolveCloudFolderTrail: (
    accountId: string,
    driveId: string | null,
    driveName: string,
    folderId: string
  ) =>
    invoke<CloudFolderBreadcrumb[]>("resolve_cloud_folder_trail", {
      accountId,
      driveId,
      driveName,
      folderId,
    }),
  rescanEnvironment: () => invoke<RescanResult>("rescan_environment"),
  inspectProject: (uprojectPath: string) =>
    invoke<ProjectInspection>("inspect_project", { uprojectPath }),
  listConfigVariants: (uprojectPath: string) =>
    invoke<ConfigVariant[]>("list_config_variants", { uprojectPath }),
  previewConfigVariant: (uprojectPath: string, variantName: string) =>
    invoke<ConfigVariantFilePreview[]>("preview_config_variant", { uprojectPath, variantName }),
  inspectHubProjectQuick: (uprojectPath: string) =>
    invoke<HubProjectQuickInfo>("inspect_hub_project_quick", { uprojectPath }),
  inspectProjectRepoConfig: (profile: BuildProfile) =>
    invoke<ProjectRepoConfigStatus>("inspect_project_repo_config", { profile }),
  saveProjectRepoConfig: (
    profile: BuildProfile,
    savePresetForConfig = true
  ) =>
    invoke<ProjectRepoConfigStatus>("save_project_repo_config", {
      profile,
      savePresetForConfig,
    }),
  resetProjectToRepoConfig: (
    profile: BuildProfile,
    presetName: string | null = null
  ) =>
    invoke<BuildProfile>("reset_project_to_repo_config", {
      profile,
      presetName,
    }),
  inspectSteamSdk: (sdkPath: string) => invoke<SteamSdkInfo>("inspect_steam_sdk", { sdkPath }),
  listSteamSessions: () => invoke<Record<string, SteamSessionStatus>>("list_steam_sessions"),
  reuseSteamAccount: (profileId: string, sourceProfileId: string) =>
    invoke<void>("reuse_steam_account", { profileId, sourceProfileId }),

  listProfiles: () => invoke<BuildProfile[]>("list_profiles"),
  createProfile: (name: string) => invoke<BuildProfile>("create_profile", { name }),
  saveProfile: (profile: BuildProfile) => invoke<BuildProfile>("save_profile", { profile }),
  duplicateProfile: (profileId: string, newName: string) =>
    invoke<BuildProfile>("duplicate_profile", { profileId, newName }),
  deleteProfiles: (profileIds: string[]) =>
    invoke<ProfilesRemoval>("delete_profiles", { profileIds }),
  /** Erases everything the app saved and opens it again as if it had just been installed. */
  resetAppData: () => invoke<void>("reset_app_data"),

  exportProfileJson: (profileId: string) =>
    invoke<string>("export_profile_json", { profileId }),
  importProfileJson: (rawJson: string) =>
    invoke<BuildProfile>("import_profile_json", { rawJson }),
  previewProfileImport: (rawJson: string) =>
    invoke<ProfileImportPreview>("preview_profile_import", { rawJson }),
  writeTextFile: (path: string, content: string) =>
    invoke<void>("write_text_file", { path, content }),
  readTextFile: (path: string) => invoke<string>("read_text_file", { path }),

  gitInspectRepo: (projectDir: string) =>
    invoke<GitRepoStatus>("git_inspect_repo", { projectDir }),
  gitListBranchesFast: (projectDir: string) =>
    invoke<GitBranchesSnapshot>("git_list_branches_fast", { projectDir }),
  gitSyncRemoteHead: (repoDir: string) =>
    invoke<GitRepoStatus>("git_sync_remote_head", { repoDir }),
  gitFetch: (repoDir: string) => invoke<string>("git_fetch", { repoDir }),
  gitCheckoutBranch: (repoDir: string, branch: string) =>
    invoke<GitRepoStatus>("git_checkout_branch", { repoDir, branch }),
  gitSyncSubmodules: (repoDir: string) =>
    invoke<GitSubmoduleSyncResult>("git_sync_submodules", { repoDir }),
  gitBuildCopyStatus: (profileId: string) =>
    invoke<BuildCopyStatus>("git_build_copy_status", { profileId }),
  gitRemoveBuildCopy: (profileId: string) =>
    invoke<BuildCopyStatus>("git_remove_build_copy", { profileId }),
  gitClearLeftoverCopies: () => invoke<ClearedCopies>("git_clear_leftover_copies"),
  gitListCommits: (repoDir: string, branchOrRef: string, limit = 50) =>
    invoke<GitCommitInfo[]>("git_list_commits", { repoDir, branchOrRef, limit }),
  githubFetchSummary: (ownerRepo: string) =>
    invoke<GitHubRepoSummary>("github_fetch_summary", { ownerRepo }),

  previewOutputPaths: (
    profile: BuildProfile,
    projectName: string,
    branch: string,
    shortCommit: string
  ) =>
    invoke<[string, string]>("preview_output_paths", {
      profile,
      projectName,
      branch,
      shortCommit,
    }),

  listOutputPresets: () => invoke<OutputPreset[]>("list_output_presets"),

  detectStorageTargets: () => invoke<DetectedSyncFolder[]>("detect_storage_targets"),

  previewOutputLayout: (
    profile: BuildProfile,
    projectName: string,
    branch: string,
    shortCommit: string
  ) =>
    invoke<OutputLayoutPreview>("preview_output_layout", {
      profile,
      projectName,
      branch,
      shortCommit,
    }),

  previewUnrealCommand: (
    profile: BuildProfile,
    projectAssociation: string,
    projectName: string,
    branch: string,
    shortCommit: string
  ) =>
    invoke<string>("preview_unreal_command", {
      profile,
      projectAssociation,
      projectName,
      branch,
      shortCommit,
    }),

  previewSteamVdf: (
    profile: BuildProfile,
    projectName: string,
    branch: string,
    shortCommit: string
  ) =>
    invoke<VdfPreview>("preview_steam_vdf", {
      profile,
      projectName,
      branch,
      shortCommit,
    }),

  openInUnrealEditor: (uprojectPath: string, engineIdOverride: string | null) =>
    invoke<void>("open_in_unreal_editor", { uprojectPath, engineIdOverride }),
  compileProjectCpp: (
    profileId: string,
    uprojectPath: string,
    engineIdOverride: string | null,
    openAfterCompile = false,
    onlyIfNeeded = false
  ) =>
    invoke<boolean>("compile_project_cpp", {
      profileId,
      uprojectPath,
      engineIdOverride,
      openAfterCompile,
      onlyIfNeeded,
    }),
  openInIde: (uprojectPath: string, ideId: string) =>
    invoke<void>("open_in_ide", { uprojectPath, ideId }),
  openFolderInExplorer: (path: string) =>
    invoke<void>("open_folder_in_explorer", { path }),
  openGitBash: (path: string) =>
    invoke<void>("open_git_bash", { path }),
  syncVersionIniNow: (uprojectPath: string, versionStr: string) =>
    invoke<boolean>("sync_version_ini_now", { uprojectPath, versionStr }),

  startPipeline: (
    profile: BuildProfile,
    mode: PipelineActionMode,
    source: BuildSource | null = null,
    overrides: ScheduleBuildOverrides | null = null
  ) =>
    invoke<string>("start_pipeline", {
      profile,
      mode,
      source,
      overrides,
    }),
  /** Cancels the run and the builds left in its click. `onlyCurrent` goes on to the next one. */
  cancelPipeline: (onlyCurrent = false) => invoke<void>("cancel_pipeline", { onlyCurrent }),
  sendSteamGuardInput: (code: string) => invoke<void>("send_steam_guard_input", { code }),
  isPipelineRunning: () => invoke<boolean>("is_pipeline_running"),

  listBuildHistory: () => invoke<BuildHistoryEntry[]>("list_build_history"),
  deleteHistoryEntry: (id: string) =>
    invoke<BuildHistoryEntry[]>("delete_history_entry", { id }),
  clearBuildHistory: () => invoke<void>("clear_build_history"),
  togglePinHistoryEntry: (id: string, pinned: boolean) =>
    invoke<BuildHistoryEntry[]>("toggle_pin_history_entry", { id, pinned }),
  getDiskVolumeInfo: (rootPath: string) =>
    invoke<DiskVolumeInfo>("get_disk_volume_info", { rootPath }),
  deleteBuildArtifacts: (ids: string[]) =>
    invoke<ArtifactCleanupResult>("delete_build_artifacts", { ids }),
  readBuildLogFile: (logPath: string) => invoke<string>("read_build_log_file", { logPath }),
  runPreflightCheck: (
    profile: BuildProfile,
    mode: PipelineActionMode,
    source: BuildSource | null = null
  ) => invoke<PreflightReport>("run_preflight_check", { profile, mode, source }),
  summarizeBuildLog: (logPath: string) =>
    invoke<BuildLogSummary>("summarize_build_log", { logPath }),
  getAppUpdateStatus: () => invoke<AppUpdateStatus>("get_app_update_status"),
  getAppUpdaterSnapshot: () => invoke<AppUpdaterSnapshot>("get_app_updater_snapshot"),
  checkAppUpdates: (manual = true, installIfReady = true) =>
    invoke<AppUpdaterSnapshot>("check_app_updates", { manual, installIfReady }),
  downloadAppUpdate: () => invoke<AppUpdaterSnapshot>("download_app_update"),
  installPendingUpdate: (restartAfterInstall = true) =>
    invoke<boolean>("install_pending_update", { restartAfterInstall }),
  getReleasePatchNotes: (version?: string | null) =>
    invoke<ReleasePatchNotes>("get_release_patch_notes", {
      version: version ?? null,
    }),
  listHotfixPatchNotes: (version?: string | null) =>
    invoke<ReleasePatchNotes[]>("list_hotfix_patch_notes", {
      version: version ?? null,
    }),

  pickFolder: async (title: string, defaultPath?: string) => {
    const res = await open({ directory: true, multiple: false, title, defaultPath });
    return typeof res === "string" ? res : null;
  },
  pickFile: async (
    title: string,
    filters: { name: string; extensions: string[] }[],
    defaultPath?: string
  ) => {
    const res = await open({ directory: false, multiple: false, title, filters, defaultPath });
    return typeof res === "string" ? res : null;
  },
  pickSavePath: async (
    title: string,
    defaultPath: string,
    filter: { name: string; extensions: string[] }
  ) => {
    const res = await save({ title, defaultPath, filters: [filter] });
    return typeof res === "string" ? res : null;
  },

  syncTraySnapshot: (snapshot: TraySnapshot) =>
    invoke<void>("sync_tray_snapshot", { snapshot }),

  getTraySnapshot: () => invoke<TraySnapshot | null>("get_tray_snapshot"),

  showMainWindow: (targetScreen?: string | null) =>
    invoke<void>("show_main_window", { targetScreen: targetScreen ?? null }),

  hideMainToTray: () => invoke<void>("hide_main_to_tray"),

  hideTrayPopup: () => invoke<void>("hide_tray_popup"),

  setTrayPinned: (pinned: boolean) =>
    invoke<boolean>("set_tray_pinned", { pinned }),

  resizeTrayPopup: (height: number) =>
    invoke<void>("resize_tray_popup", { height }),

  triggerTrayCommand: (action: string, profileId?: string | null) =>
    invoke<void>("trigger_tray_command", {
      action,
      profileId: profileId ?? null,
    }),

  openPromptWindow: (kind: string, profileId?: string | null) =>
    invoke<void>("open_prompt_window", {
      kind,
      profileId: profileId ?? null,
    }),

  getActivePrompt: () =>
    invoke<{ kind: string; profileId?: string | null } | null>(
      "get_active_prompt"
    ),

  resizePromptWindow: (height: number) =>
    invoke<void>("resize_prompt_window", { height }),

  hidePromptWindow: () => invoke<void>("hide_prompt_window"),

  showTrayNotification: (payload: TrayNotificationPayload) =>
    invoke<void>("show_tray_notification", { payload }),

  getTrayNotification: () =>
    invoke<TrayNotificationPayload | null>("get_tray_notification"),

  resizeNotifyWindow: (height: number) =>
    invoke<void>("resize_notify_window", { height }),

  hideTrayNotification: () => invoke<void>("hide_tray_notification"),

  isMainWindowActive: () => invoke<boolean>("is_main_window_active"),

  exitApplication: (cancelActive = false) =>
    invoke<void>("exit_application", { cancelActive }),
};
