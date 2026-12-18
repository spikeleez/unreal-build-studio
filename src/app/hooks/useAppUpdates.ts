import { useState, type Dispatch, type SetStateAction } from "react";
import type { AppUpdateStatus } from "../../api/tauri";
import type { AppUpdaterSnapshot } from "../../types/models";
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
  updateModalOpen: boolean;
  openUpdateModal: () => void;
  closeUpdateModal: () => void;
}

export function useAppUpdates(): AppUpdatesState {
  const [updateStatus, setUpdateStatus] = useState<AppUpdateStatus | null>(null);
  const [updaterSnapshot, setUpdaterSnapshot] = useState<AppUpdaterSnapshot | null>(null);
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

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
    updateModalOpen,
    openUpdateModal: () => setUpdateModalOpen(true),
    closeUpdateModal: () => setUpdateModalOpen(false),
  };
}

export function hasVisibleTitlebarUpdate(
  snapshot: AppUpdaterSnapshot | null | undefined
): snapshot is AppUpdaterSnapshot {
  return Boolean(
    snapshot &&
      (snapshot.phase === "available" ||
        snapshot.phase === "downloading" ||
        snapshot.phase === "ready" ||
        snapshot.phase === "installing")
  );
}
