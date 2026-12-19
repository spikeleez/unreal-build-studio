import React, { useEffect } from "react";
import { api } from "../../api/tauri";
import { ElasticScrollArea } from "../../components/MotionPrimitives";
import { ProjectBuildPanel } from "../../components/projectPage/ProjectBuildPanel";
import { ProjectGitPanel } from "../../components/projectPage/ProjectGitPanel";
import { ProjectInfoPanel } from "../../components/projectPage/ProjectInfoPanel";
import { ProjectSteamPanel } from "../../components/projectPage/ProjectSteamPanel";
import { ProjectVersionPanel } from "../../components/projectPage/ProjectVersionPanel";
import { useI18n } from "../../i18n";
import type { BuildProfile } from "../../types/models";
import { useWorkspace } from "../AppControllerContext";

const ProjectPanelPage: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="h-full flex flex-col min-w-0 overflow-hidden">
    <ElasticScrollArea
      wrapperClassName="flex-1 min-h-0"
      className="px-[40px] pt-[18px] pb-[28px]"
      contentClassName="flex flex-col gap-[16px] max-w-[1120px]"
    >
      {children}
    </ElasticScrollArea>
  </div>
);

export const ProjectOverviewScreen: React.FC = () => {
  const {
    engines,
    gitStatus,
    history,
    importProfileJson,
    inspection,
    openBuildDetails,
    openExportProfile,
    profile,
    resetProjectToRepo,
    saveProjectToRepo,
    sdkInfo,
    setScreen,
    showToast,
  } = useWorkspace();

  return (
    <ProjectPanelPage>
      <ProjectInfoPanel
        profile={profile}
        engines={engines}
        inspection={inspection}
        gitStatus={gitStatus}
        sdkInfo={sdkInfo}
        history={history}
        onOpenBuildDetails={openBuildDetails}
        onOpenHistoryScreen={() => setScreen("history")}
        onExportConfig={(p) => void openExportProfile(p)}
        onImportConfig={importProfileJson}
        onSaveToRepo={async (p) => {
          await saveProjectToRepo(p);
        }}
        onResetToRepo={async (p) => {
          await resetProjectToRepo(p, null);
        }}
        onShowToast={showToast}
      />
    </ProjectPanelPage>
  );
};

export const ProjectUnrealScreen: React.FC = () => {
  const {
    changeProfile,
    engines,
    history,
    inspection,
    previewConfigLayouts,
    previewGroupDir,
    previewOutDir,
    previewRootDir,
    previewZipPath,
    profile,
    setScreen,
    settings,
  } = useWorkspace();

  return (
    <ProjectPanelPage>
      <ProjectBuildPanel
        profile={profile}
        settings={settings}
        engines={engines}
        inspection={inspection}
        history={history}
        previewRootDir={previewRootDir}
        previewGroupDir={previewGroupDir}
        previewOutDir={previewOutDir}
        previewZipPath={previewZipPath}
        previewConfigLayouts={previewConfigLayouts}
        onChangeProfile={changeProfile}
        onOpenCloudTab={() => setScreen("cloud")}
      />
    </ProjectPanelPage>
  );
};

export const ProjectGitScreen: React.FC = () => {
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
    openSettings,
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

  const handleSelectBranchOrMode = async (
    mode: "default_branch" | "branch" | "commit",
    branch: string
  ) => {
    const updated: BuildProfile = {
      ...profile,
      gitConfig: {
        ...profile.gitConfig,
        targetMode: mode,
        targetBranch: mode === "default_branch" ? "" : branch,
        targetCommit: mode === "commit" ? profile.gitConfig.targetCommit : null,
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
  };

  const handlePickWorktreeDir = async () => {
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
  };

  return (
    <ProjectPanelPage>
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
        onSelectBranchOrMode={(mode, branch) => void handleSelectBranchOrMode(mode, branch)}
        onPickWorktreeDir={() => void handlePickWorktreeDir()}
        onOpenGlobalGithubSettings={() => openSettings("integrations")}
      />
    </ProjectPanelPage>
  );
};

export const ProjectSteamScreen: React.FC = () => {
  const { t } = useI18n();
  const {
    changeProfile,
    inspectSteamSdk,
    isRunning,
    openReview,
    openSettings,
    profile,
    profileSecrets,
    sdkInfo,
    setExistingUploadDir,
    setProfileSecrets,
    setScreen,
    settings,
    showToast,
    vdfPreview,
  } = useWorkspace();

  const handleSaveSteamSecrets = async (username?: string, password?: string) => {
    const status = await api.updateProfileSecrets(profile.id, {
      steamUsername: username,
      steamPassword: password,
    });
    setProfileSecrets(status);
    showToast(
      t(
        "Credenciais Steam protegidas no cofre DPAPI.",
        "Steam credentials protected in DPAPI vault."
      )
    );
  };

  const handlePickSdkDir = async () => {
    const dir = await api.pickFolder(
      t("Selecionar pasta raiz do Steamworks SDK", "Select Steamworks SDK root folder")
    );
    if (dir) {
      changeProfile({
        ...profile,
        steamConfig: { ...profile.steamConfig, steamSdkPathOverride: dir },
      });
      inspectSteamSdk(dir);
    }
  };

  const handleUploadExistingBuild = async () => {
    const dir = await api.pickFolder(
      t(
        "Selecionar pasta da build pronta para enviar",
        "Select packaged build folder ready to upload"
      ),
      profile.outputConfig.outputRootDir
    );
    if (dir) {
      setExistingUploadDir(dir);
      openReview("upload");
    }
  };

  return (
    <ProjectPanelPage>
      <ProjectSteamPanel
        profile={profile}
        defaultSdkPath={settings.defaultSteamSdkPath}
        sdkInfo={sdkInfo}
        secretsStatus={profileSecrets}
        vdfPreview={vdfPreview}
        isRunning={isRunning}
        onChangeProfile={changeProfile}
        onSaveSteamSecrets={(u, p) => void handleSaveSteamSecrets(u, p)}
        onPickSdkDir={() => void handlePickSdkDir()}
        onReinspectSdk={() =>
          inspectSteamSdk(
            profile.steamConfig.steamSdkPathOverride.trim() || settings.defaultSteamSdkPath
          )
        }
        onOpenSteamGuard={() => setScreen("steam_guard")}
        onOpenGlobalSteamSettings={() => openSettings("integrations")}
        onUploadExistingBuild={() => void handleUploadExistingBuild()}
      />
    </ProjectPanelPage>
  );
};

export const ProjectVersionScreen: React.FC = () => {
  const { gitStatus, history, openExportProfile, profile, changeProfile, saveProjectToRepo, showToast } =
    useWorkspace();

  return (
    <ProjectPanelPage>
      <ProjectVersionPanel
        profile={profile}
        gitStatus={gitStatus}
        history={history}
        onChangeProfile={changeProfile}
        onExportConfig={(p) => void openExportProfile(p)}
        onSaveToRepo={async (p) => {
          await saveProjectToRepo(p);
        }}
        onShowToast={showToast}
      />
    </ProjectPanelPage>
  );
};
