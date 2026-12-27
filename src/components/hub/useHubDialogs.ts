import { useCallback, useState } from "react";
import type { BuildProfile, EngineInstallation } from "../../types/models";

export type HubDialog =
  | { kind: "add_engine" }
  | { kind: "audit" }
  /** `engine` is set when the projects leave because their engine is being removed. */
  | { kind: "remove"; profiles: BuildProfile[]; engine: EngineInstallation | null };

export interface HubDialogsState {
  dialog: HubDialog | null;
  openDialog: (dialog: HubDialog) => void;
  closeDialog: () => void;
}

export function useHubDialogs(): HubDialogsState {
  const [dialog, setDialog] = useState<HubDialog | null>(null);
  const closeDialog = useCallback(() => setDialog(null), []);
  return { dialog, openDialog: setDialog, closeDialog };
}
