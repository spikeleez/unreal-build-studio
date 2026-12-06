import { useCallback, useState } from "react";
import { api } from "../../api/tauri";
import type { CloseBehavior, GlobalSettings } from "../../types/models";
import { useTauriEvent } from "../../hooks/useTauriEvent";

export type CloseChoice = "tray" | "exit";

export interface AppCloseFlow {
  closeDialogOpen: boolean;
  activeTaskExitOpen: boolean;
  requestClose: () => Promise<void>;
  confirmCloseChoice: (choice: CloseChoice, remember: boolean) => Promise<void>;
  confirmCloseAnyway: () => Promise<void>;
  cancelCloseDialog: () => void;
  dismissActiveTaskExit: () => void;
}

export function useAppCloseFlow(
  settings: GlobalSettings | null,
  isRunning: boolean,
  persistSettings: (next: GlobalSettings) => Promise<void>
): AppCloseFlow {
  const [closeDialogOpen, setCloseDialogOpen] = useState(false);
  const [activeTaskExitOpen, setActiveTaskExitOpen] = useState(false);

  const mustConfirmExit = isRunning && settings?.confirmBeforeExitWhileRunning !== false;

  const requestClose = async () => {
    const behavior: CloseBehavior = settings?.closeBehavior || "ask";
    if (behavior === "tray") {
      await api.hideMainToTray().catch(() => {});
      return;
    }
    if (behavior === "exit") {
      if (mustConfirmExit) {
        setActiveTaskExitOpen(true);
        return;
      }
      await api.exitApplication(isRunning).catch(() => {});
      return;
    }
    setCloseDialogOpen(true);
  };

  const confirmCloseChoice = async (choice: CloseChoice, remember: boolean) => {
    setCloseDialogOpen(false);
    if (remember && settings) {
      await persistSettings({ ...settings, closeBehavior: choice });
    }
    if (choice === "tray") {
      await api.hideMainToTray().catch(() => {});
      return;
    }
    if (mustConfirmExit) {
      setActiveTaskExitOpen(true);
      return;
    }
    await api.exitApplication(false).catch(() => {});
  };

  const confirmCloseAnyway = async () => {
    setActiveTaskExitOpen(false);
    await api.exitApplication(true).catch(() => {});
  };

  const cancelCloseDialog = useCallback(() => setCloseDialogOpen(false), []);
  const dismissActiveTaskExit = useCallback(() => setActiveTaskExitOpen(false), []);

  useTauriEvent<void>("app-close-requested", () => requestClose());

  return {
    closeDialogOpen,
    activeTaskExitOpen,
    requestClose,
    confirmCloseChoice,
    confirmCloseAnyway,
    cancelCloseDialog,
    dismissActiveTaskExit,
  };
}
