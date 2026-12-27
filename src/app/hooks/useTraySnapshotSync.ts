import { useEffect, useMemo } from "react";
import { api } from "../../api/tauri";
import type { TraySnapshot } from "../../types/models";
import { buildTraySnapshot, type TraySnapshotInput } from "../services/traySnapshot";

export type TraySnapshotSource = Omit<TraySnapshotInput, "elapsedSecs"> & {
  runStartedAt: number | null;
};

export function useTraySnapshotSync(source: TraySnapshotSource, enabled: boolean): TraySnapshot {
  const {
    theme,
    appAccent,
    language,
    profiles,
    activeProfile,
    engines,
    engineAssociation,
    history,
    previewOutDir,
    isRunning,
    progress,
    runStartedAt,
    lastRunError,
    lastRunErrorStage,
    stageTrack,
    lastRunActionMode,
  } = source;

  const snapshot = useMemo<TraySnapshot>(
    () =>
      buildTraySnapshot({
        theme,
        appAccent,
        language,
        profiles,
        activeProfile,
        engines,
        engineAssociation,
        history,
            previewOutDir,
        isRunning,
        progress,
        elapsedSecs: runStartedAt ? Math.floor((Date.now() - runStartedAt) / 1000) : 0,
        lastRunError,
        lastRunErrorStage,
        stageTrack,
        lastRunActionMode,
      }),
    [
      theme,
      appAccent,
      language,
      profiles,
      activeProfile,
      engines,
      engineAssociation,
      history,
        previewOutDir,
      isRunning,
      progress,
      runStartedAt,
      lastRunError,
      lastRunErrorStage,
      stageTrack,
      lastRunActionMode,
    ]
  );

  useEffect(() => {
    if (!enabled) return;
    void api.syncTraySnapshot(snapshot).catch(() => {});
  }, [enabled, snapshot]);

  return snapshot;
}
