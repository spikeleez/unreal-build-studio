import { useCallback, useState } from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import type { EngineInstallation } from "../../types/models";
import { engineMatchesAssociation } from "../../utils/format";
import { findEnclosingEngine } from "../../utils/missingEngine";

export interface AddGameState {
  adding: boolean;
  /** Asks for a .uproject and adds it. The engine comes from the file unless one is given. */
  addGame: (engine?: EngineInstallation) => Promise<void>;
}

export function useAddGame(): AddGameState {
  const { createHubGameProfile, engines, refreshHubProjects, showToast, t } = useWorkspace();
  const [adding, setAdding] = useState(false);

  const addGame = useCallback<AddGameState["addGame"]>(
    async (engine) => {
      const uprojectPath = await api.pickFile(
        t("Selecionar o .uproject do jogo", "Select the game's .uproject"),
        [{ name: "Unreal Project", extensions: ["uproject"] }]
      );
      if (!uprojectPath) return;
      setAdding(true);
      try {
        const quickInfo = await api.inspectHubProjectQuick(uprojectPath);
        const { engineAssociation } = quickInfo;
        const chosen =
          engine ?? (engineAssociation.trim() ? null : findEnclosingEngine(engines, uprojectPath));
        const matches = chosen && engineMatchesAssociation(chosen, engineAssociation);
        await createHubGameProfile({
          uprojectPath,
          engineId: chosen && !matches ? chosen.id : "",
          steamAppId: "",
          quickInfo,
        });
        await refreshHubProjects();
      } catch (e) {
        showToast(String(e));
      } finally {
        setAdding(false);
      }
    },
    [createHubGameProfile, engines, refreshHubProjects, showToast, t]
  );

  return { adding, addGame };
}
