import React, { useEffect } from "react";
import { api } from "../../api/tauri";
import type { BuildProfile } from "../../types/models";
import { SourceView, VersionView } from "../../views/SourceAndVersionView";
import { useWorkspace } from "../AppControllerContext";

export const SourceScreen: React.FC = () => {
  const {
    browseUproject,
    changeProfile,
    commits,
    fetchRemote,
    fetchingGit,
    ghSummary,
    gitStatus,
    globalSecrets,
    inspection,
    isRunning,
    loadCommitsForRef,
    profile,
    pullBranch,
    pullingBranch,
    refreshProjectAndGit,
    setScreen,
    settings,
    startPipeline,
    syncSubmodules,
    syncingSubmodules,
    t,
  } = useWorkspace();

  useEffect(() => {
    if (profile.uprojectPath.trim() && commits.length === 0) {
      void refreshProjectAndGit(profile, true);
    }
  }, [profile.id]);

  return (
    <SourceView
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
      onBrowseUproject={() => void browseUproject()}
      onRefreshGit={() => void refreshProjectAndGit(profile, true)}
      onFetchRemote={() => void fetchRemote()}
      onPullBranch={(branch) => void pullBranch(branch, false)}
      onSyncSubmodules={() => void syncSubmodules()}
      onSyncNow={() => void startPipeline("git_only")}
      onSelectBranchOrMode={async (mode, branch) => {
        const updated: BuildProfile = {
          ...profile,
          gitConfig: {
            ...profile.gitConfig,
            targetMode: mode,
            targetBranch: mode === "default_branch" ? "" : branch,
            targetCommit:
              mode === "commit" ? profile.gitConfig.targetCommit : null,
          },
        };
        changeProfile(updated);
        if (gitStatus?.repoRoot) {
          const refName =
            mode === "default_branch"
              ? ghSummary?.defaultBranch || gitStatus.defaultBranch || branch
              : branch;
          await loadCommitsForRef(gitStatus.repoRoot, refName);
        }
      }}
      onPickWorktreeDir={async () => {
        const dir = await api.pickFolder(
          t("Pasta do Git Worktree isolado", "Isolated Git worktree folder"),
          settings.defaultWorktreeRoot
        );
        if (dir) {
          changeProfile({
            ...profile,
            gitConfig: { ...profile.gitConfig, worktreePath: dir },
          });
        }
      }}
      onNavigate={setScreen}
    />
  );
};

export const VersionScreen: React.FC = () => {
  const {
    changeProfile,
    gitStatus,
    history,
    profile,
    setScreen,
    settings,
  } = useWorkspace();

  return (
    <VersionView
      profile={profile}
      gitStatus={gitStatus}
      history={history}
      authorName={settings.authorDisplayName}
      onChangeProfile={changeProfile}
      onNavigate={setScreen}
    />
  );
};
