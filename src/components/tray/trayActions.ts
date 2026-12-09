import type { TraySnapshot } from "../../types/models";

export type TrayRunAction = "full" | "build" | "upload";
export type TrayCommandAction = TrayRunAction | "cancel" | "switch_profile";
export type TrayConfirmAction = "full" | "upload" | "cancel";

const CONFIRM_ACTIONS: ReadonlySet<TrayCommandAction> = new Set<TrayCommandAction>([
  "full",
  "upload",
  "cancel",
]);

export function requiresConfirmation(action: TrayCommandAction): action is TrayConfirmAction {
  return CONFIRM_ACTIONS.has(action);
}

export function isRunActionAvailable(action: TrayRunAction, snapshot: TraySnapshot | null): boolean {
  if (!snapshot || snapshot.isRunning || !snapshot.activeProfile || !snapshot.canRunActions) {
    return false;
  }
  return action === "upload" ? snapshot.canUploadSteam : true;
}
