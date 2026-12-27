import { useCallback, useState } from "react";
import { api } from "../../api/tauri";
import type { HubProject } from "../../components/hub/hubProject";
import type { BuildProfile } from "../../types/models";
import { formatCheckoutBranchMessage, formatSubmoduleSyncMessage } from "../../utils/format";
import { invalidateBranchesCache } from "../services/fastCache";
import type { Translate } from "../types";
import type { ProjectInspectionState } from "./useProjectInspection";

export interface GitActionsDeps {
  activeProfile: BuildProfile | null;
  project: ProjectInspectionState;
  refreshHubProject: (profileId: string) => Promise<void>;
  showToast: (message: string) => void;
  t: Translate;
}

export interface GitActions {
  /** Repository being changed right now. */
  busyGitRoot: string | null;
  /** Switches the branch open in the project folder. Builds never need it. */
  openBranch: (target: HubProject, branch: string) => Promise<void>;
  syncSubmodules: (target: HubProject) => Promise<void>;
}

/** Git operations that change the project folder, for any project of the Hub. */
export function useGitActions({
  activeProfile,
  project,
  refreshHubProject,
  showToast,
  t,
}: GitActionsDeps): GitActions {
  const { refreshProjectAndGit } = project;
  const [busyGitRoot, setBusyGitRoot] = useState<string | null>(null);

  const changeRepository = useCallback(
    async (target: HubProject, change: (repoRoot: string) => Promise<string>) => {
      const repoRoot = target.gitRoot;
      if (!repoRoot) return;
      setBusyGitRoot(repoRoot);
      try {
        showToast(await change(repoRoot));
      } catch (e) {
        showToast(String(e));
      } finally {
        invalidateBranchesCache(repoRoot);
        await refreshHubProject(target.profile.id);
        if (activeProfile?.id === target.profile.id) await refreshProjectAndGit(activeProfile, false);
        setBusyGitRoot(null);
      }
    },
    [activeProfile, refreshHubProject, refreshProjectAndGit, showToast]
  );

  const openBranch = useCallback(
    (target: HubProject, branch: string) =>
      changeRepository(target, async (repoRoot) => {
        const status = await api.gitCheckoutBranch(repoRoot, branch);
        return formatCheckoutBranchMessage(status.currentBranch || branch, status, t);
      }),
    [changeRepository, t]
  );

  const syncSubmodules = useCallback(
    (target: HubProject) =>
      changeRepository(target, async (repoRoot) =>
        formatSubmoduleSyncMessage(await api.gitSyncSubmodules(repoRoot), t)
      ),
    [changeRepository, t]
  );

  return { busyGitRoot, openBranch, syncSubmodules };
}
