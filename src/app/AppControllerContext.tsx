import React, { createContext, useContext } from "react";
import type { BuildProfile, GlobalSettings } from "../types/models";
import { normalizeThemeMode } from "../utils/format";
import type { AppController } from "./useAppController";

const AppControllerContext = createContext<AppController | null>(null);

export const AppControllerProvider: React.FC<{
  controller: AppController;
  children: React.ReactNode;
}> = ({ controller, children }) => (
  <AppControllerContext.Provider value={controller}>{children}</AppControllerContext.Provider>
);

export function useAppControllerContext(): AppController {
  const controller = useContext(AppControllerContext);
  if (!controller) {
    throw new Error("useAppControllerContext must be used inside AppControllerProvider.");
  }
  return controller;
}

export type Workspace = ReturnType<typeof flattenWorkspace>;

function flattenWorkspace(c: AppController, profile: BuildProfile, settings: GlobalSettings) {
  return {
    profile,
    settings,
    theme: normalizeThemeMode(settings.theme),
    t: c.t,
    language: c.language,
    showToast: c.showToast,
    screen: c.navigation.screen,
    setScreen: c.navigation.setScreen,
    reviewScope: c.navigation.reviewScope,
    setReviewScope: c.navigation.setReviewScope,
    openReview: c.navigation.openReview,
    openSettings: c.navigation.openSettings,
    settingsRequestedTab: c.navigation.settingsRequestedTab,
    setSettings: c.settingsState.setSettings,
    persistSettings: c.settingsState.persistSettings,
    globalSecrets: c.settingsState.globalSecrets,
    setGlobalSecrets: c.settingsState.setGlobalSecrets,
    profiles: c.profilesState.profiles,
    profileSecrets: c.profilesState.profileSecrets,
    setProfileSecrets: c.profilesState.setProfileSecrets,
    changeProfile: c.profilesState.changeProfile,
    inspection: c.project.inspection,
    gitStatus: c.project.gitStatus,
    commits: c.project.commits,
    ghSummary: c.project.ghSummary,
    refreshProjectAndGit: c.project.refreshProjectAndGit,
    loadCommitsForRef: c.project.loadCommitsForRef,
    engines: c.environment.engines,
    ides: c.environment.ides,
    diskInfo: c.environment.diskInfo,
    sdkInfo: c.environment.sdkInfo,
    rescanning: c.environment.rescanning,
    refreshDiskAndSdk: c.environment.refreshDiskAndSdk,
    inspectSteamSdk: c.environment.inspectSteamSdk,
    updateStatus: c.updates.updateStatus,
    updaterSnapshot: c.updates.updaterSnapshot,
    setUpdaterSnapshot: c.updates.setUpdaterSnapshot,
    currentAppVersion: c.updates.currentAppVersion,
    dismissedUpdateVersion: c.updates.dismissedUpdateVersion,
    dismissUpdate: c.updates.dismissUpdate,
    toast: c.toast,
    isRunning: c.pipeline.isRunning,
    runningProfileId: c.runningProfileId,
    cppCompileByProfile: c.cppCompileByProfile,
    autoDetect: c.autoDetect,
    progress: c.pipeline.progress,
    logs: c.pipeline.logs,
    elapsedSecs: c.pipeline.elapsedSecs,
    steamGuardPrompt: c.pipeline.steamGuardPrompt,
    clearSteamGuardPrompt: c.pipeline.clearSteamGuardPrompt,
    lastRunError: c.pipeline.lastRunError,
    lastRunActionMode: c.pipeline.lastRunActionMode,
    previewRootDir: c.previews.previewRootDir,
    previewGroupDir: c.previews.previewGroupDir,
    previewOutDir: c.previews.previewOutDir,
    previewZipPath: c.previews.previewZipPath,
    previewConfigLayouts: c.previews.previewConfigLayouts,
    uatPreviewCmd: c.previews.uatPreviewCmd,
    vdfPreview: c.previews.vdfPreview,
    history: c.history,
    setHistory: c.setHistory,
    selectedHistoryEntry: c.selectedHistoryEntry,
    setSelectedHistoryEntry: c.setSelectedHistoryEntry,
    existingUploadDir: c.existingUploadDir,
    setExistingUploadDir: c.setExistingUploadDir,
    exportedProfileTarget: c.exportedProfileTarget,
    exportedJson: c.exportedJson,
    fetchingGit: c.fetchingGit,
    pullingBranch: c.pullingBranch,
    syncingSubmodules: c.syncingSubmodules,
    setCancelModalOpen: c.modals.setCancelModalOpen,
    setCleanupModalOpen: c.modals.setCleanupModalOpen,
    setPatchNotesOpen: c.modals.setPatchNotesOpen,
    ...c.actions,
  };
}

export function useWorkspace(): Workspace {
  const controller = useAppControllerContext();
  const profile = controller.profilesState.activeProfile;
  const settings = controller.settingsState.settings;
  if (!profile || !settings) {
    throw new Error("useWorkspace requires a loaded profile and settings.");
  }
  return flattenWorkspace(controller, profile, settings);
}
