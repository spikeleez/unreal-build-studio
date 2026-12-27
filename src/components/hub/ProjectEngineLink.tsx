import React from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { getEngineFolderLabel } from "../../utils/format";
import { ForgeSelect } from "../ForgeUI";
import type { ProjectSlotProps } from "./hubProject";

/** Replaces the run bar of a project whose engine is not in the Hub. */
export const ProjectEngineLink: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  const { visibleEngines, saveSpecificProfile, showToast } = useWorkspace();

  const link = async (engineId: string) => {
    try {
      await saveSpecificProfile({ ...project.profile, engineIdOverride: engineId });
    } catch (e) {
      showToast(String(e));
    }
  };

  return (
    <div className="w-full max-w-[280px]">
      <ForgeSelect
        aria-label={t("Engine do projeto", "Project engine")}
        value=""
        disabled={visibleEngines.length === 0}
        onChange={(e) => {
          if (e.target.value) void link(e.target.value);
        }}
      >
        <option value="">{t("Escolher a engine…", "Choose the engine…")}</option>
        {visibleEngines.map((engine) => (
          <option key={engine.installDir} value={engine.id}>
            {getEngineFolderLabel(engine)}
          </option>
        ))}
      </ForgeSelect>
    </div>
  );
};
