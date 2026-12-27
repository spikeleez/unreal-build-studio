import { useCallback, useEffect, useState } from "react";
import { automationApi } from "../../api/automation";
import type { ScheduleBranchCatalog } from "../../types/automation";

export interface ScheduleBranches {
  catalog: ScheduleBranchCatalog | null;
  loading: boolean;
  /** Asks the remote for branches created since the last fetch. */
  refresh: () => void;
}

/** Branches that every project of a schedule could build. */
export function useScheduleBranches(profileIds: readonly string[]): ScheduleBranches {
  const key = profileIds.join("|");
  const [catalog, setCatalog] = useState<ScheduleBranchCatalog | null>(null);
  const [request, setRequest] = useState({ key, remote: false });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!key) {
      setCatalog(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    automationApi
      .inspectScheduleBranches(key.split("|"), request.remote && request.key === key)
      .then((next) => {
        if (!cancelled) setCatalog(next);
      })
      .catch(() => {
        if (!cancelled) setCatalog(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [key, request]);

  const refresh = useCallback(() => setRequest({ key, remote: true }), [key]);

  return { catalog, loading, refresh };
}
