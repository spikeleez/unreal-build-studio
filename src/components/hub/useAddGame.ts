import { useCallback, useState } from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import type { EngineInstallation } from "../../types/models";
import { engineMatchesAssociation } from "../../utils/format";

export interface AddGameState {
  adding: boolean;
  /** Asks for a .uproject and adds it. The engine comes from the file unless one is given. */
  addGame: (engine?: EngineInstallation) => Promise<void>;
}

export function useAddGame(): AddGameState {
  const { createHubGameProfile, refreshHubProjects, showToast, t } = useWorkspace();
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
        const matches = engine && engineMatchesAssociation(engine, quickInfo.engineAssociation);
        await createHubGameProfile({
          uprojectPath,
          engineId: engine && !matches ? engine.id : "",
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
    [createHubGameProfile, refreshHubProjects, showToast, t]
  );

  return { adding, addGame };
}
