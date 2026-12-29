import { useCallback, useState } from "react";
import type { BuildProfile, EngineInstallation } from "../../types/models";
import type { HubPlugin } from "../plugins/hubPlugin";

export type HubDialog =
  | { kind: "add_engine" }
  | { kind: "add_plugin" }
  | { kind: "audit" }
  | {
      kind: "remove";
      profiles: BuildProfile[];
      engines: EngineInstallation[];
      plugins: HubPlugin[];
    };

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
