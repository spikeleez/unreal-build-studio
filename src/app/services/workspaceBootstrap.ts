import { api, type AppUpdateStatus } from "../../api/tauri";
import type { ScreenId } from "../../components/ForgeUI";
import type {
  AppUpdaterSnapshot,
  BuildHistoryEntry,
  BuildProfile,
  GlobalSecretsStatus,
  GlobalSettings,
} from "../../types/models";
import { FALLBACK_APP_VERSION } from "../types";

export interface WorkspaceSnapshot {
  settings: GlobalSettings;
  profiles: BuildProfile[];
  history: BuildHistoryEntry[];
  globalSecrets: GlobalSecretsStatus;
  updateStatus: AppUpdateStatus | null;
  updaterSnapshot: AppUpdaterSnapshot | null;
  running: boolean;
}

export interface InitialWorkspaceRoute {
  profile: BuildProfile | null;
  screen: ScreenId | null;
  openPatchNotes: boolean;
}

export async function loadWorkspaceSnapshot(): Promise<WorkspaceSnapshot> {
  const [settings, profiles, history, globalSecrets, updateStatus, updaterSnapshot, running] =
    await Promise.all([
      api.getGlobalSettings(),
      api.listProfiles(),
      api.listBuildHistory().catch(() => [] as BuildHistoryEntry[]),
      api.getGlobalSecretsStatus().catch(() => ({ hasGithubPat: false })),
      api.getAppUpdateStatus().catch(() => null),
      api.getAppUpdaterSnapshot().catch(() => null),
      api.isPipelineRunning().catch(() => false),
    ]);
  return { settings, profiles, history, globalSecrets, updateStatus, updaterSnapshot, running };
}

export function resolveInitialRoute(snapshot: WorkspaceSnapshot): InitialWorkspaceRoute {
  const { settings, profiles, running } = snapshot;
  const profile =
    profiles.find((p) => p.id === settings.activeProfileId) ?? profiles[0] ?? null;

  if (!profile) {
    return { profile: null, screen: null, openPatchNotes: false };
  }

  if (!settings.hasCompletedWelcome) {
    return { profile, screen: running ? "run" : "welcome", openPatchNotes: false };
  }

  const detectedVersion =
    snapshot.updateStatus?.currentVersion ||
    snapshot.updaterSnapshot?.currentVersion ||
    FALLBACK_APP_VERSION;
  const screen: ScreenId = !profile.uprojectPath.trim()
    ? "onboarding"
    : running
    ? "run"
    : "overview";
  return {
    profile,
    screen,
    openPatchNotes: (settings.lastSeenAppVersion || "") !== detectedVersion,
  };
}
