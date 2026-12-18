import React from "react";
import { api } from "../../api/tauri";
import { AutoDetectModal } from "../../components/AutoDetectModal";
import { McpApprovalModal } from "../../components/McpApprovalModal";
import { ProjectOverlayModal } from "../../components/projectOverlay/ProjectOverlayModal";
import { ActiveTaskExitModal, CloseAppModal } from "../../components/TrayUI";
import type { ArtifactCleanupResult } from "../../types/models";
import { formatBytes } from "../../utils/format";
import { CleanupConfirmModal } from "../../views/OutputDiskView";
import { CancelConfirmModal } from "../../views/PipelineExecutionViews";
import { PatchNotesModal } from "../../views/WelcomeAndPatchNotesView";
import { useAppControllerContext, useWorkspace } from "../AppControllerContext";
import { useMcpApprovals } from "../hooks/useMcpApprovals";

export const AppGlobalModals: React.FC = () => {
  const { modals, closeFlow, traySnapshot, actions, autoDetect } = useAppControllerContext();
  const mcpApprovals = useMcpApprovals();
  const {
    currentAppVersion,
    diskInfo,
    elapsedSecs,
    engines,
    history,
    language,
    profile,
    profiles,
    refreshDiskAndSdk,
    setHistory,
    settings,
    showToast,
    t,
    updateStatus,
    updaterSnapshot,
  } = useWorkspace();

  const handleCleaned = (res: ArtifactCleanupResult) => {
    void refreshDiskAndSdk(profile, settings);
    api.listBuildHistory().then(setHistory).catch(() => {});
    const freed = formatBytes(res.freedBytes, language);
    showToast(
      t(
        `Limpeza concluída: ${res.deletedCount} build(s) removida(s), ${freed} liberados.`,
        `Cleanup finished: ${res.deletedCount} build(s) removed, ${freed} freed.`
      )
    );
  };

  return (
    <>
      <ProjectOverlayModal />

      <AutoDetectModal
        open={autoDetect.open}
        isFirstRun={autoDetect.firstRun}
        scanning={autoDetect.scanning}
        applying={autoDetect.applying}
        engines={engines}
        discoveredProjects={autoDetect.discoveredProjects}
        existingProfiles={profiles}
        settings={settings}
        onRescan={() => void autoDetect.rescan()}
        onClose={autoDetect.dismiss}
        onApply={autoDetect.apply}
      />

      <McpApprovalModal
        request={mcpApprovals.current}
        pendingCount={mcpApprovals.pendingCount}
        onRespond={(approved, remember) => void mcpApprovals.respond(approved, remember)}
      />

      <CancelConfirmModal
        open={modals.cancelModalOpen}
        onClose={() => modals.setCancelModalOpen(false)}
        buildNumber={profile.versionConfig.buildNumber}
        onConfirmCancel={async () => {
          modals.setCancelModalOpen(false);
          await api.cancelPipeline().catch(() => {});
        }}
      />

      <CleanupConfirmModal
        open={modals.cleanupModalOpen}
        onClose={() => modals.setCleanupModalOpen(false)}
        profileName={profile.name}
        diskInfo={diskInfo}
        latestSuccessfulId={
          history.find((h) => h.status === "success" && h.outputSizeBytes > 0)?.id ?? null
        }
        onCleaned={handleCleaned}
      />

      <CloseAppModal
        open={closeFlow.closeDialogOpen}
        onCancel={closeFlow.cancelCloseDialog}
        onConfirm={(choice, remember) => void closeFlow.confirmCloseChoice(choice, remember)}
      />

      <ActiveTaskExitModal
        open={closeFlow.activeTaskExitOpen}
        snapshot={traySnapshot}
        elapsedSecs={elapsedSecs}
        onKeepRunning={closeFlow.dismissActiveTaskExit}
        onInterruptAndExit={() => void closeFlow.confirmCloseAnyway()}
      />

      <PatchNotesModal
        open={modals.patchNotesOpen}
        appVersion={currentAppVersion}
        repoUrl={updaterSnapshot?.repoUrl || updateStatus?.repoUrl}
        onDismiss={actions.dismissPatchNotes}
      />
    </>
  );
};
