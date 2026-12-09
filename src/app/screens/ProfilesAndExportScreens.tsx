import React from "react";
import { api } from "../../api/tauri";
import type { BuildProfile } from "../../types/models";
import { ExportConfigView } from "../../views/ProfilesAndExportView";
import { useWorkspace } from "../AppControllerContext";

export const ExportConfigScreen: React.FC<{ target: BuildProfile }> = ({ target }) => {
  const {
    exportedJson,
    setScreen,
    showToast,
    t,
  } = useWorkspace();

  return (
    <ExportConfigView
      profile={target}
      exportedJson={exportedJson}
      onSaveToFile={async (fileName) => {
        const path = await api.saveJsonFile(fileName);
        if (!path) return;
        await api.writeTextFile(path, exportedJson);
        showToast(
          t(
            `Configuração exportada com segurança para ${path}`,
            `Configuration safely exported to ${path}`
          )
        );
      }}
      onSaveToRepo={async () => {
        try {
          const res = await api.saveProjectRepoConfig(target, true);
          showToast(
            t(
              `Salvo no repositório: ${res.fileName}`,
              `Saved to repository: ${res.fileName}`
            )
          );
        } catch (e) {
          showToast(String(e));
        }
      }}
      onNavigate={setScreen}
    />
  );
};
