import React from "react";
import { McpApprovalModal } from "../../components/McpApprovalModal";
import { PatchNotesModal } from "../../components/PatchNotesModal";
import { ProfileImportWizardModal } from "../../components/ProfileImportWizardModal";
import { ForgeConfirmDialog } from "../../components/ForgeUI";
import { DetectOnPcModal } from "../../components/hub/DetectOnPcModal";
import { CloseAppDialog } from "../../components/shell/CloseAppDialog";
import { describeRunningTask } from "../../components/tray/runningTaskText";
import { UpdateAvailableModal } from "../../components/UpdateAvailableModal";
import { useElapsedSecs } from "../../hooks/useElapsedSecs";
import { useAppControllerContext, useWorkspace } from "../AppControllerContext";
import { useMcpApprovals } from "../hooks/useMcpApprovals";

const RunningExitDialog: React.FC = () => {
  const { closeFlow } = useAppControllerContext();
  const { profiles, progress, runningProfileId, runStartedAt, t } = useWorkspace();
  const elapsedSecs = useElapsedSecs(closeFlow.activeTaskExitOpen ? runStartedAt : null);
  const project = profiles.find((item) => item.id === runningProfileId);
  return (
    <ForgeConfirmDialog
      open={closeFlow.activeTaskExitOpen}
      title={t("Sair e cancelar a build?", "Quit and cancel the build?")}
      message={describeRunningTask(
        project?.name ?? t("Projeto", "Project"),
        progress?.stage,
        elapsedSecs,
        t
      )}
      confirmLabel={t("Sair e cancelar", "Quit and cancel")}
      cancelLabel={t("Deixar terminar", "Let it finish")}
      onConfirm={() => void closeFlow.confirmCloseAnyway()}
      onCancel={closeFlow.dismissActiveTaskExit}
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

      <DetectOnPcModal
        open={autoDetect.open}
        scanning={autoDetect.scanning}
        applying={autoDetect.applying}
        engines={engines}
        hiddenEngines={settings.hiddenEngines ?? []}
        discoveredProjects={autoDetect.discoveredProjects}
        profiles={profiles}
        onRescan={() => void autoDetect.rescan()}
        onClose={autoDetect.dismiss}
        onApply={autoDetect.apply}
      />

      <McpApprovalModal
        request={mcpApprovals.current}
        pendingCount={mcpApprovals.pendingCount}
        onRespond={(approved, remember) => void mcpApprovals.respond(approved, remember)}
      />

      <CloseAppDialog
        open={closeFlow.closeDialogOpen}
        onCancel={closeFlow.cancelCloseDialog}
        onConfirm={(choice, remember) => void closeFlow.confirmCloseChoice(choice, remember)}
      />

      <RunningExitDialog />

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
