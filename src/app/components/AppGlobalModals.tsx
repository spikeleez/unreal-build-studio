import React from "react";
import { AutoDetectModal } from "../../components/AutoDetectModal";
import { McpApprovalModal } from "../../components/McpApprovalModal";
import { PatchNotesModal } from "../../components/PatchNotesModal";
import { ProfileImportWizardModal } from "../../components/ProfileImportWizardModal";
import { ActiveTaskExitModal, CloseAppModal } from "../../components/TrayUI";
import { UpdateAvailableModal } from "../../components/UpdateAvailableModal";
import { useElapsedSecs } from "../../hooks/useElapsedSecs";
import { useAppControllerContext, useWorkspace } from "../AppControllerContext";
import { useMcpApprovals } from "../hooks/useMcpApprovals";

const RunningExitModal: React.FC = () => {
  const { closeFlow, traySnapshot } = useAppControllerContext();
  const { runStartedAt } = useWorkspace();
  const elapsedSecs = useElapsedSecs(closeFlow.activeTaskExitOpen ? runStartedAt : null);
  return (
    <ActiveTaskExitModal
      open={closeFlow.activeTaskExitOpen}
      snapshot={traySnapshot}
      elapsedSecs={elapsedSecs}
      onKeepRunning={closeFlow.dismissActiveTaskExit}
      onInterruptAndExit={() => void closeFlow.confirmCloseAnyway()}
    />
  );
};

/** Dialogs that can open at any moment, over the Hub or over a surface. */
export const AppGlobalModals: React.FC = () => {
  const { closeFlow, autoDetect, profileImport, updates, patchNotes } = useAppControllerContext();
  const mcpApprovals = useMcpApprovals();
  const {
    currentAppVersion,
    engines,
    isRunning,
    openSurface,
    profiles,
    settings,
    showToast,
    updateStatus,
    updaterSnapshot,
  } = useWorkspace();

  return (
    <>
      <ProfileImportWizardModal
        open={profileImport.open}
        applying={profileImport.applying}
        preview={profileImport.preview}
        cloudAccounts={settings.cloudAccounts ?? []}
        defaultBuildsRoot={settings.defaultBuildsRoot}
        onClose={profileImport.dismiss}
        onApply={profileImport.apply}
        onOpenCloudTab={() => {
          profileImport.dismiss();
          openSurface("settings", { params: { section: "accounts" } });
        }}
      />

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

      <CloseAppModal
        open={closeFlow.closeDialogOpen}
        onCancel={closeFlow.cancelCloseDialog}
        onConfirm={(choice, remember) => void closeFlow.confirmCloseChoice(choice, remember)}
      />

      <RunningExitModal />

      <PatchNotesModal
        open={patchNotes.open}
        appVersion={currentAppVersion}
        repoUrl={updaterSnapshot?.repoUrl || updateStatus?.repoUrl}
        onDismiss={patchNotes.dismiss}
      />

      <UpdateAvailableModal
        open={updates.updateModalOpen}
        snapshot={updaterSnapshot}
        isRunning={isRunning}
        onClose={updates.closeUpdateModal}
        onError={showToast}
      />
    </>
  );
};
