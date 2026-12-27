import { useEffect, useState } from "react";
import { api } from "../../api/tauri";
import type { GitCommitInfo } from "../../types/models";

const COMMIT_COUNT = 40;

/** Latest commits of a branch, or none while there is no repository. */
export function useRecentCommits(repoRoot: string | null, branch: string): GitCommitInfo[] {
  const [commits, setCommits] = useState<GitCommitInfo[]>([]);

  useEffect(() => {
    if (!repoRoot) {
      setCommits([]);
      return;
    }
    let disposed = false;
    api
      .gitListCommits(repoRoot, branch, COMMIT_COUNT)
      .then((list) => !disposed && setCommits(list))
      .catch(() => !disposed && setCommits([]));
    return () => {
      disposed = true;
    };
  }, [repoRoot, branch]);

  return commits;
}
