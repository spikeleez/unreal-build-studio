import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api/tauri";
import { listProjectBranches, type ProjectBranch } from "../../utils/gitTarget";
import { normalizePathKey } from "../../utils/paths";
import { getCachedBranches, setCachedBranches } from "../services/fastCache";

/** Opening the list asks the remote on its own only when the last answer is older than this. */
const FETCH_AGAIN_AFTER_MS = 2 * 60 * 1000;

const lastFetchAt = new Map<string, number>();

export interface RepoBranchesState {
  /** Null until the first answer. */
  branches: ProjectBranch[] | null;
  fetching: boolean;
  /** Why the list may be out of date. */
  error: string | null;
  fetchRemote: () => Promise<void>;
  reload: () => Promise<void>;
}

function needsFetch(repoRoot: string): boolean {
  return Date.now() - (lastFetchAt.get(normalizePathKey(repoRoot)) ?? 0) > FETCH_AGAIN_AFTER_MS;
}

/** Branches of a repository, from this PC at once and from the remote right after. */
export function useRepoBranches(repoRoot: string, canFetch: boolean): RepoBranchesState {
  const [snapshot, setSnapshot] = useState(() => getCachedBranches(repoRoot));
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const next = await api.gitListBranchesFast(repoRoot);
    setCachedBranches(repoRoot, next);
    setSnapshot(next);
  }, [repoRoot]);

  const fetchRemote = useCallback(async () => {
    setFetching(true);
    setError(null);
    try {
      await api.gitFetch(repoRoot);
      lastFetchAt.set(normalizePathKey(repoRoot), Date.now());
      await reload();
    } catch (e) {
      setError(String(e));
    } finally {
      setFetching(false);
    }
  }, [reload, repoRoot]);

  useEffect(() => {
    void reload()
      .catch((e: unknown) => setError(String(e)))
      .then(() => {
        if (canFetch && needsFetch(repoRoot)) void fetchRemote();
      });
  }, [repoRoot]);

  const branches = useMemo(() => snapshot && listProjectBranches(snapshot), [snapshot]);
  return { branches, fetching, error, fetchRemote, reload };
}
