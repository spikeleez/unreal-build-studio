import React from "react";
import { api } from "../../api/tauri";
import type { PipelineActionMode } from "../../types/models";
import { CancelledView, ExecutionLogsView, FailureResumeView, ReviewView } from "../../views/PipelineExecutionViews";
import { useWorkspace } from "../AppControllerContext";
import { resolveUploadSourceDir } from "../../utils/uploadSource";

export const ReviewScreen: React.FC = () => {
  const {
    changeProfile,
    diskInfo,
    engines,
    existingUploadDir,
    gitStatus,
    history,
    inspection,
    previewGroupDir,
    previewOutDir,
    previewZipPath,
    profile,
    pullBranch,
    pullingBranch,
    reviewScope,
    sdkInfo,
    setExistingUploadDir,
    setReviewScope,
    setScreen,
    startPipeline,
    t,
  } = useWorkspace();

  return (
    <ReviewView
      key={profile.id}
      scope={reviewScope}
      onChangeScope={setReviewScope}
      profile={profile}
      engines={engines}
      inspection={inspection}
      gitStatus={gitStatus}
      sdkInfo={sdkInfo}
      diskInfo={diskInfo}
      previewGroupDir={previewGroupDir}
      previewOutDir={previewOutDir}
      previewZipPath={previewZipPath}
      existingUploadDir={existingUploadDir}
      history={history}
      pullingBranch={pullingBranch}
      onPickExistingUploadDir={async () => {
        const dir = await api.pickFolder(
          t(
            "Selecionar pasta da build existente",
            "Select existing build folder"
          ),
          profile.outputConfig.outputRootDir
        );
        if (dir) setExistingUploadDir(dir);
      }}
      onPullBranch={(branch) => void pullBranch(branch, false)}
      onStartExecution={(runOverrides) => {
        const mode: PipelineActionMode =
          reviewScope === "build"
            ? "unreal_only"
            : reviewScope === "upload"
            ? "steam_only"
            : "full_pipeline";
        const override =
          reviewScope === "upload"
            ? resolveUploadSourceDir(existingUploadDir, history, profile.id, previewOutDir)
            : null;
        void startPipeline(mode, override, undefined, runOverrides);
      }}
      onChangeProfile={changeProfile}
      onNavigate={setScreen}
    />
  );
};

export const RunScreen: React.FC = () => {
  const {
    elapsedSecs,
    exportLogsTxt,
    logs,
    persistSettings,
    profile,
    progress,
    reviewScope,
    setCancelModalOpen,
    setScreen,
    settings,
    steamGuardPrompt,
  } = useWorkspace();

  return (
    <ExecutionLogsView
      profile={profile}
      scope={reviewScope}
      progress={progress}
      logs={logs}
      elapsedSecs={elapsedSecs}
      autoScroll={settings.autoScrollLogs}
      hasSteamGuardPrompt={Boolean(steamGuardPrompt)}
      onToggleAutoScroll={(v) => {
        const next = { ...settings, autoScrollLogs: v };
        void persistSettings(next);
      }}
      onExportLogs={() => void exportLogsTxt()}
      onRequestCancel={() => setCancelModalOpen(true)}
      onNavigate={setScreen}
    />
  );
};

export const CancelledScreen: React.FC = () => {
  const {
    openReview,
    profile,
    selectedHistoryEntry,
    setScreen,
  } = useWorkspace();

  return (
    <CancelledView
      profile={profile}
      lastCancelledEntry={selectedHistoryEntry}
      onNavigate={setScreen}
      onOpenReviewUpload={() => {
        openReview("upload");
      }}
    />
  );
};

export const FailureScreen: React.FC = () => {
  const {
    exportLogsTxt,
    lastRunActionMode,
    lastRunError,
    logs,
    openReview,
    profile,
    selectedHistoryEntry,
    setScreen,
    t,
  } = useWorkspace();

  return (
    <FailureResumeView
      profile={profile}
      errorMessage={
        lastRunError ||
        t("Erro durante execução da pipeline.", "Error during pipeline execution.")
      }
      logs={logs}
      lastFailedEntry={selectedHistoryEntry}
      onExportLogs={() => void exportLogsTxt()}
      onRetryUploadOnly={() => {
        openReview(
          lastRunActionMode === "unreal_only" ? "build" : "upload"
        );
      }}
      onNavigate={setScreen}
    />
  );
};
