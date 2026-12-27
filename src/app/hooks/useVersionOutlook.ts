import { useCallback, useEffect, useRef, useState } from "react";
import { versionsApi } from "../../api/versions";
import { useLatestRef } from "../../hooks/useLatestRef";
import type { BuildProfile } from "../../types/models";
import type { VersionOutlook } from "../../types/versions";

/** A chip visits Google Drive on its own only when the last visit is older than this. */
const STALE_AFTER_MS = 10 * 60 * 1000;

export interface VersionOutlookState {
  /** Null until the first answer. */
  outlook: VersionOutlook | null;
  refreshing: boolean;
  /** Visits the team's folder on Google Drive. */
  refresh: () => Promise<void>;
}

function isStale(outlook: VersionOutlook): boolean {
  const { state, checkedAt } = outlook.shared;
  return state === "cached" && (!checkedAt || Date.now() - Date.parse(checkedAt) > STALE_AFTER_MS);
}

/** Next version of a project and the builds behind it. `revision` changes when a build finished. */
export function useVersionOutlook(profile: BuildProfile, revision: string): VersionOutlookState {
  const profileRef = useLatestRef(profile);
  const [outlook, setOutlook] = useState<VersionOutlook | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const requestRef = useRef(0);

  const load = useCallback(
    async (visitDrive: boolean): Promise<VersionOutlook | null> => {
      const request = ++requestRef.current;
      setRefreshing(visitDrive);
      const next = await versionsApi.outlook(profileRef.current, visitDrive).catch(() => null);
      if (request !== requestRef.current) return null;
      setRefreshing(false);
      if (next) setOutlook(next);
      return next;
    },
    [profileRef]
  );

  const basis = JSON.stringify([profile.versionConfig, profile.outputConfig.cloudTarget, revision]);
  useEffect(() => {
    void load(false).then((cached) => {
      if (cached && isStale(cached)) void load(true);
    });
    return () => {
      requestRef.current += 1;
    };
  }, [load, profile.id, basis]);

  const refresh = useCallback(async () => {
    await load(true);
  }, [load]);

  return { outlook, refreshing, refresh };
}
