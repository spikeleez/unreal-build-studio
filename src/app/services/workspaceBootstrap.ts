import { api, type AppUpdateStatus } from "../../api/tauri";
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

export interface WorkspaceStart {
  profile: BuildProfile | null;
  /** The app was updated since the last launch, so its notes are shown once. */
  appWasUpdated: boolean;
}

export async function loadWorkspaceSnapshot(): Promise<WorkspaceSnapshot> {
  const [settings, profiles, history, globalSecrets, updateStatus, updaterSnapshot, running] =
    await Promise.all([
      api.getGlobalSettings(),
      api.listProfiles(),
      api.listBuildHistory().catch(() => [] as BuildHistoryEntry[]),
      api.getGlobalSecretsStatus().catch(() => ({ hasGithubPat: false, hasSteamPublisherKey: false })),
      api.getAppUpdateStatus().catch(() => null),
      api.getAppUpdaterSnapshot().catch(() => null),
      api.isPipelineRunning().catch(() => false),
    ]);
  return { settings, profiles, history, globalSecrets, updateStatus, updaterSnapshot, running };
}

function detectAppVersion(snapshot: WorkspaceSnapshot): string {
  return (
    snapshot.updateStatus?.currentVersion ||
    snapshot.updaterSnapshot?.currentVersion ||
    FALLBACK_APP_VERSION
  );
}

export function resolveWorkspaceStart(snapshot: WorkspaceSnapshot): WorkspaceStart {
  const { settings, profiles } = snapshot;
  return {
    profile: profiles.find((p) => p.id === settings.activeProfileId) ?? profiles[0] ?? null,
    appWasUpdated:
      Boolean(settings.hasCompletedWelcome) &&
      (settings.lastSeenAppVersion || "") !== detectAppVersion(snapshot),
  };
}

/** Remembers which version was opened, so its notes show up once. */
export function withLaunchRecorded(snapshot: WorkspaceSnapshot): GlobalSettings {
  const { settings } = snapshot;
  const version = detectAppVersion(snapshot);
  if (settings.hasCompletedWelcome && settings.lastSeenAppVersion === version) return settings;
  return {
    ...settings,
    hasCompletedWelcome: true,
    lastSeenAppVersion: version,
  };
}
