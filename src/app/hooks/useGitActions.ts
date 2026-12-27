import { useState } from "react";
import { api } from "../../api/tauri";
import type { BuildProfile, GitBranchPullResult } from "../../types/models";
import {
  formatCheckoutBranchMessage,
  formatPullBranchMessage,
  formatSubmoduleSyncMessage,
} from "../../utils/format";
import { invalidateBranchesCache, setCachedGitStatus } from "../services/fastCache";
import type { Translate } from "../types";
import type { ProjectInspectionState } from "./useProjectInspection";

export interface GitActionsDeps {
  activeProfile: BuildProfile | null;
  project: ProjectInspectionState;
  replaceProfile: (saved: BuildProfile) => void;
  showToast: (message: string) => void;
  t: Translate;
}

export interface GitActions {
  fetchingGit: boolean;
  pullingBranch: string | null;
  syncingSubmodules: boolean;
  fetchRemote: () => Promise<void>;
  pullBranch: (branch: string, checkout?: boolean) => Promise<GitBranchPullResult | null>;
  checkoutActiveBranch: (branch: string) => Promise<boolean>;
  syncSubmodules: () => Promise<void>;
}

/** Git operations on the repository of the active project. */
export function useGitActions({
  activeProfile,
  project,
  replaceProfile,
  showToast,
  t,
}: GitActionsDeps): GitActions {
  const { refreshProjectAndGit } = project;
  const [fetchingGit, setFetchingGit] = useState(false);
  const [pullingBranch, setPullingBranch] = useState<string | null>(null);
  const [syncingSubmodules, setSyncingSubmodules] = useState(false);

  const fetchRemote = async () => {
    if (!activeProfile || !project.gitStatus?.repoRoot) return;
    setFetchingGit(true);
    try {
      await api.gitFetch(project.gitStatus.repoRoot);
      invalidateBranchesCache(project.gitStatus.repoRoot);
      await refreshProjectAndGit(activeProfile, true);
      showToast(
        t("Branches e tags atualizadas com sucesso.", "Branches and tags updated successfully.")
      );
    } catch (e) {
      showToast(t(`Erro no git fetch: ${String(e)}`, `Git fetch error: ${String(e)}`));
    } finally {
      setFetchingGit(false);
    }
  };

  const pullBranch = async (
    branch: string,
    checkout = false
  ): Promise<GitBranchPullResult | null> => {
    const repoRoot = project.gitStatus?.repoRoot || project.inspection?.projectDir;
    if (!activeProfile || !repoRoot || !branch.trim()) return null;
    setPullingBranch(branch);
    try {
      const res = await api.gitPullBranch(repoRoot, branch, checkout);
      invalidateBranchesCache(repoRoot);
      setCachedGitStatus(repoRoot, res.status);
      let nextProfile = activeProfile;
      if (checkout) {
        const updated: BuildProfile = {
          ...activeProfile,
          gitConfig: {
            ...activeProfile.gitConfig,
            targetMode: "branch",
            targetBranch: res.branch,
            targetCommit: null,
          },
        };
        const saved = await api.saveProfile(updated);
        replaceProfile(saved);
        nextProfile = saved;
      }
      await refreshProjectAndGit(nextProfile, true);
      showToast(formatPullBranchMessage(res, t));
      return res;
    } catch (e) {
      showToast(String(e));
      return null;
    } finally {
      setPullingBranch(null);
    }
  };

  const checkoutActiveBranch = async (branch: string): Promise<boolean> => {
    const repoRoot = project.gitStatus?.repoRoot || project.inspection?.projectDir;
    if (!activeProfile || !repoRoot || !branch.trim()) return false;
    try {
      const nextStatus = await api.gitCheckoutBranch(repoRoot, branch);
      const confirmedBranch = nextStatus.currentBranch || branch;
      invalidateBranchesCache(repoRoot);
      setCachedGitStatus(repoRoot, nextStatus);
      const updated: BuildProfile = {
        ...activeProfile,
        gitConfig: {
          ...activeProfile.gitConfig,
          targetMode: "branch",
          targetBranch: confirmedBranch,
          targetCommit: null,
        },
      };
      const saved = await api.saveProfile(updated);
      replaceProfile(saved);
      await refreshProjectAndGit(saved, true);
      showToast(formatCheckoutBranchMessage(confirmedBranch, nextStatus, t));
      return true;
    } catch (e) {
      showToast(String(e));
      return false;
    }
  };

  const syncSubmodules = async () => {
    const repoRoot = project.gitStatus?.repoRoot || project.inspection?.projectDir;
    if (!activeProfile || !repoRoot) return;
    setSyncingSubmodules(true);
    try {
      const res = await api.gitSyncSubmodules(repoRoot);
      invalidateBranchesCache(repoRoot);
      setCachedGitStatus(repoRoot, res.status);
      await refreshProjectAndGit(activeProfile, true);
      showToast(formatSubmoduleSyncMessage(res, t));
    } catch (e) {
      showToast(
        t(
          `Erro ao atualizar submódulos: ${String(e)}`,
          `Failed to update submodules: ${String(e)}`
        )
      );
    } finally {
      setSyncingSubmodules(false);
    }
  };

  return {
    fetchingGit,
    pullingBranch,
    syncingSubmodules,
    fetchRemote,
    pullBranch,
    checkoutActiveBranch,
    syncSubmodules,
  };
}
