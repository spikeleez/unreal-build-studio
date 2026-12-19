import React from "react";
import { PlatformBuildView } from "../../views/PlatformBuildView";
import { useWorkspace } from "../AppControllerContext";

export const PlatformBuildScreen: React.FC = () => {
  const {
    changeProfile,
    checkoutActiveBranch,
    engines,
    existingUploadDir,
    gitStatus,
    inspection,
    isRunning,
    openExportProfile,
    previewRootDir,
    previewGroupDir,
    previewOutDir,
    previewZipPath,
    previewConfigLayouts,
    profile,
    profiles,
    pullBranch,
    pullingBranch,
    resetProjectToRepo,
    saveProjectToRepo,
    sdkInfo,
    setExistingUploadDir,
    setScreen,
    settings,
    showToast,
    startPipeline,
  } = useWorkspace();

  return (
    <PlatformBuildView
      profile={profile}
      profiles={profiles}
      settings={settings}
      engines={engines}
      inspection={inspection}
      gitStatus={gitStatus}
      sdkInfo={sdkInfo}
      previewRootDir={previewRootDir}
      previewGroupDir={previewGroupDir}
      previewOutDir={previewOutDir}
      previewZipPath={previewZipPath}
      previewConfigLayouts={previewConfigLayouts}
      existingUploadDir={existingUploadDir}
      isRunning={isRunning}
      pullingBranch={pullingBranch}
      onChangeProfile={changeProfile}
      onChangeExistingUploadDir={setExistingUploadDir}
      onSelectBranch={checkoutActiveBranch}
      onPullBranch={(b) => pullBranch(b, false)}
      onBackToHub={() => setScreen("overview")}
      onNavigate={setScreen}
      onStartPipeline={(mode) =>
        startPipeline(mode, mode === "steam_only" ? existingUploadDir : null)
      }
      onResetToRepo={(presetName) => resetProjectToRepo(profile, presetName)}
      onSaveToRepo={() => saveProjectToRepo(profile)}
      onExportConfig={() => void openExportProfile(profile)}
      onShowToast={showToast}
    />
  );
};
