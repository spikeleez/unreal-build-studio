import React from "react";
import { api } from "../../api/tauri";
import { OutputDiskView } from "../../views/OutputDiskView";
import { useWorkspace } from "../AppControllerContext";

export const OutputScreen: React.FC = () => {
  const {
    changeProfile,
    diskInfo,
    existingUploadDir,
    history,
    isRunning,
    previewRootDir,
    previewGroupDir,
    previewOutDir,
    previewZipPath,
    previewConfigLayouts,
    profile,
    refreshDiskAndSdk,
    setCleanupModalOpen,
    setScreen,
    settings,
    startPipeline,
    t,
  } = useWorkspace();

  return (
    <OutputDiskView
      profile={profile}
      settings={settings}
      previewRootDir={previewRootDir}
      previewGroupDir={previewGroupDir}
      previewOutDir={previewOutDir}
      previewZipPath={previewZipPath}
      previewConfigLayouts={previewConfigLayouts}
      diskInfo={diskInfo}
      history={history}
      isRunning={isRunning}
      onChangeProfile={changeProfile}
      onPickOutputRoot={async () => {
        const dir = await api.pickFolder(
          t(
            "Selecionar pasta raiz das builds",
            "Select builds root folder"
          ),
          profile.outputConfig.outputRootDir
        );
        if (dir) {
          const next = {
            ...profile,
            outputConfig: {
              ...profile.outputConfig,
              outputRootDir: dir,
            },
          };
          changeProfile(next);
          void refreshDiskAndSdk(next, settings);
        }
      }}
      onPickZipDir={async () => {
        const dir = await api.pickFolder(
          t(
            "Selecionar pasta de destino do .zip",
            "Select .zip destination folder"
          ),
          profile.outputConfig.outputRootDir
        );
        if (dir) {
          changeProfile({
            ...profile,
            outputConfig: {
              ...profile.outputConfig,
              zipOutputDir: dir,
            },
          });
        }
      }}
      onRunZipOnly={() =>
        void startPipeline("zip_only", existingUploadDir || previewOutDir)
      }
      onOpenCleanupModal={() => setCleanupModalOpen(true)}
      onNavigate={setScreen}
    />
  );
};
