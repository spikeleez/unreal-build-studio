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
    openSurface: c.surfaces.openSurface,
    closeSurface: c.surfaces.closeSurface,
    persistSettings: c.settingsState.persistSettings,
    setSettings: c.settingsState.setSettings,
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
    visibleEngines: c.visibleEngines,
    ides: c.environment.ides,
    diskInfo: c.environment.diskInfo,
    sdkInfo: c.environment.sdkInfo,
    rescanning: c.environment.rescanning,
    discoverEnvironment: c.environment.discoverEnvironment,
    refreshDiskAndSdk: c.environment.refreshDiskAndSdk,
    inspectSteamSdk: c.environment.inspectSteamSdk,
    updateStatus: c.updates.updateStatus,
    updaterSnapshot: c.updates.updaterSnapshot,
    setUpdaterSnapshot: c.updates.setUpdaterSnapshot,
    currentAppVersion: c.updates.currentAppVersion,
    isRunning: c.pipeline.isRunning,
    progress: c.pipeline.progress,
    runStartedAt: c.pipeline.runStartedAt,
    steamGuardPrompt: c.pipeline.steamGuardPrompt,
    clearSteamGuardPrompt: c.pipeline.clearSteamGuardPrompt,
    lastRunError: c.pipeline.lastRunError,
    lastRunOutcome: c.pipeline.lastRunOutcome,
    lastRunActionMode: c.pipeline.lastRunActionMode,
    ...c.previews,
    history: c.history,
    setHistory: c.setHistory,
    buildQueue: c.queue,
    buildSchedules: c.schedules,
    showPatchNotes: c.patchNotes.show,
    openAutoDetect: c.autoDetect.openModal,
    importProfile: c.profileImport.openFilePickerAndPreview,
    ...c.hub,
    steamSessions: c.steamSessions,
    ...c.cppCompile,
    ...c.gitActions,
    ...c.runs,
    ...c.activeProject,
    ...c.library,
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
