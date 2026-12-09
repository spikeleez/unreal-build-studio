import { useEffect, useMemo, type MutableRefObject } from "react";
import { api } from "../../api/tauri";
import type { TraySnapshot } from "../../types/models";
import { buildTraySnapshot, type TraySnapshotInput } from "../services/traySnapshot";

export type TraySnapshotSource = Omit<TraySnapshotInput, "elapsedSecs"> & {
  elapsedSecsRef: MutableRefObject<number>;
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
    gitStatus,
    ghSummary,
    history,
    existingUploadDir,
    previewOutDir,
    isRunning,
    progress,
    elapsedSecsRef,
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
        gitStatus,
        ghSummary,
        history,
        existingUploadDir,
        previewOutDir,
        isRunning,
        progress,
        elapsedSecs: elapsedSecsRef.current,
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
      gitStatus,
      ghSummary,
      history,
      existingUploadDir,
      previewOutDir,
      isRunning,
      progress,
      elapsedSecsRef,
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
