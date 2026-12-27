import React from "react";
import { Plus } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { engineTitle } from "../../utils/format";
import { findMissingEngine } from "../../utils/missingEngine";
import { ForgeButton, ForgeSelect } from "../ForgeUI";
import type { ProjectSlotProps } from "./hubProject";
import { useHubEngines } from "./useHubEngines";

/** Replaces the run bar of a project whose engine is not in the Hub. */
export const ProjectEngineLink: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  const { engines, visibleEngines, saveSpecificProfile, showToast } = useWorkspace();
  const { restoreEngine } = useHubEngines();
  const missing = findMissingEngine(project.profile, project.engineAssociation, engines);

  const link = async (engineId: string) => {
    try {
      await saveSpecificProfile({ ...project.profile, engineIdOverride: engineId });
    } catch (e) {
      showToast(String(e));
    }
  };

  const describe = (): string => {
    if (project.isMissing) {
      return t(
        "O .uproject não foi encontrado. Ele foi movido, apagado ou está em um disco desconectado.",
        "The .uproject was not found. It was moved, deleted or is on a disconnected drive."
      );
    }
    switch (missing.kind) {
      case "hidden":
        return t(
          `Usa a ${engineTitle(missing.engine)}, que está neste PC mas fora do Hub.`,
          `Uses ${engineTitle(missing.engine)}, which is on this PC but not in the Hub.`
        );
      case "not_installed":
        return t(
          `Pede a UE ${missing.version}, que não foi encontrada neste PC.`,
          `Needs UE ${missing.version}, which was not found on this PC.`
        );
      case "source":
        return t(
          "Usa uma engine compilada. Escolha qual é.",
          "Uses an engine built from source. Choose which one."
        );
    }
  };

  return (
    <div className="min-w-0 flex flex-col gap-[8px]">
      <p className="m-0 text-[12px] leading-[16px] text-[var(--label-secondary)]">{describe()}</p>
      {!project.isMissing && (
        <div className="flex flex-wrap items-center gap-[8px]">
          {missing.kind === "hidden" && (
            <ForgeButton onClick={() => void restoreEngine(missing.engine)}>
              <Plus className="w-[14px] h-[14px]" />
              {t(
                `Adicionar ${engineTitle(missing.engine)}`,
                `Add ${engineTitle(missing.engine)}`
              )}
            </ForgeButton>
          )}
          {visibleEngines.length > 0 && (
            <div className="w-[240px]">
              <ForgeSelect
                aria-label={t("Engine do projeto", "Project engine")}
                value=""
                onChange={(e) => {
                  if (e.target.value) void link(e.target.value);
                }}
              >
                <option value="">{t("Escolher a engine…", "Choose the engine…")}</option>
                {visibleEngines.map((engine) => (
                  <option key={engine.installDir} value={engine.id}>
                    {engineTitle(engine)}
                  </option>
                ))}
              </ForgeSelect>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
