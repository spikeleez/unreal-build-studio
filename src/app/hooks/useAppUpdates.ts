import { useState, type Dispatch, type SetStateAction } from "react";
import type { AppUpdateStatus } from "../../api/tauri";
import type { AppUpdaterSnapshot, GlobalSettings } from "../../types/models";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import { FALLBACK_APP_VERSION } from "../types";

export interface AppUpdatesState {
  updateStatus: AppUpdateStatus | null;
  setUpdateStatus: Dispatch<SetStateAction<AppUpdateStatus | null>>;
  updaterSnapshot: AppUpdaterSnapshot | null;
  setUpdaterSnapshot: Dispatch<SetStateAction<AppUpdaterSnapshot | null>>;
  currentAppVersion: string;
  dismissedUpdateVersion: string | null;
  dismissUpdate: (version: string) => void;
}

export function useAppUpdates(): AppUpdatesState {
  const [updateStatus, setUpdateStatus] = useState<AppUpdateStatus | null>(null);
  const [updaterSnapshot, setUpdaterSnapshot] = useState<AppUpdaterSnapshot | null>(null);
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string | null>(null);

  useTauriEvent<AppUpdaterSnapshot>("app-updater-changed", setUpdaterSnapshot);

  return {
    updateStatus,
    setUpdateStatus,
    updaterSnapshot,
    setUpdaterSnapshot,
    currentAppVersion:
      updaterSnapshot?.currentVersion || updateStatus?.currentVersion || FALLBACK_APP_VERSION,
    dismissedUpdateVersion,
    dismissUpdate: setDismissedUpdateVersion,
  };
}

export function shouldShowUpdateBanner(
  snapshot: AppUpdaterSnapshot | null,
  settings: GlobalSettings,
  dismissedVersion: string | null
): snapshot is AppUpdaterSnapshot {
  return Boolean(
    snapshot &&
      (snapshot.phase === "ready" ||
        (snapshot.phase === "available" && settings.autoDownloadUpdates === false)) &&
      dismissedVersion !== snapshot.availableVersion
  );
}
