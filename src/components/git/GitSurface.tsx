import React, { useEffect } from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useI18n } from "../../i18n";
import type { GitTargetMode } from "../../types/models";
import { ProjectGitPanel } from "../projectPage/ProjectGitPanel";
import { SurfaceBody } from "../surface/ForgeSurface";

export const GitSurface: React.FC<SurfaceProps<"git">> = () => {
  const { t } = useI18n();
  const {
    changeProfile,
    commits,
    fetchingGit,
    fetchRemote,
    ghSummary,
    gitStatus,
    globalSecrets,
    inspection,
    isRunning,
    loadCommitsForRef,
    openSurface,
    profile,
    pullBranch,
    pullingBranch,
    refreshProjectAndGit,
    settings,
    syncSubmodules,
    syncingSubmodules,
  } = useWorkspace();

  useEffect(() => {
    if (profile.uprojectPath.trim() && commits.length === 0) {
      void refreshProjectAndGit(profile, true);
    }
  }, [profile.id]);

  const selectTarget = async (mode: GitTargetMode, branch: string) => {
    changeProfile({
      ...profile,
      gitConfig: {
        ...profile.gitConfig,
        targetMode: mode,
        targetBranch: mode === "default_branch" ? "" : branch,
        targetCommit: mode === "commit" ? profile.gitConfig.targetCommit : null,
      },
    });
    if (!gitStatus?.repoRoot) return;
    const ref =
      mode === "default_branch"
        ? ghSummary?.defaultBranch || gitStatus.defaultBranch || branch
        : branch;
    await loadCommitsForRef(gitStatus.repoRoot, ref);
  };

  const pickWorktree = async () => {
    const dir = await api.pickFolder(
      t("Pasta do worktree isolado", "Isolated worktree folder"),
      settings.defaultWorktreeRoot
    );
    if (dir) {
      changeProfile({ ...profile, gitConfig: { ...profile.gitConfig, worktreePath: dir } });
    }
  };

  return (
    <SurfaceBody>
      <ProjectGitPanel
        profile={profile}
        inspection={inspection}
        gitStatus={gitStatus}
        commits={commits}
        ghSummary={ghSummary}
        hasGithubPat={globalSecrets.hasGithubPat}
        defaultWorktreeRoot={settings.defaultWorktreeRoot}
        fetchingGit={fetchingGit}
        pullingBranch={pullingBranch}
        syncingSubmodules={syncingSubmodules}
        isRunning={isRunning}
        onChangeProfile={changeProfile}
        onFetchRemote={() => void fetchRemote()}
        onPullBranch={(b) => void pullBranch(b, false)}
        onSyncSubmodules={() => void syncSubmodules()}
        onSelectBranchOrMode={(mode, branch) => void selectTarget(mode, branch)}
        onPickWorktreeDir={() => void pickWorktree()}
        onOpenGlobalGithubSettings={() =>
          openSurface("settings", { params: { section: "accounts" }, returnTo: "git" })
        }
      />
    </SurfaceBody>
  );
};
