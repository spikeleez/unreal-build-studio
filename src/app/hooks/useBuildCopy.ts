import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api/tauri";
import type { BuildCopyStatus } from "../../types/models";

export interface BuildCopyState {
  /** Null until it is measured. */
  copy: BuildCopyStatus | null;
  refresh: () => Promise<void>;
  removeCopy: () => Promise<void>;
}

/** Folder where the branches that are not open are built. It comes and goes with the runs. */
export function useBuildCopy(profileId: string, isRunning: boolean): BuildCopyState {
  const [copy, setCopy] = useState<BuildCopyStatus | null>(null);
  const requestRef = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++requestRef.current;
    const status = await api.gitBuildCopyStatus(profileId).catch(() => null);
    if (request === requestRef.current) setCopy(status);
  }, [profileId]);

  useEffect(() => {
    void refresh();
    return () => {
      requestRef.current += 1;
    };
  }, [isRunning, refresh]);

  const removeCopy = useCallback(async () => {
    setCopy(await api.gitRemoveBuildCopy(profileId));
  }, [profileId]);

  return { copy, refresh, removeCopy };
}
