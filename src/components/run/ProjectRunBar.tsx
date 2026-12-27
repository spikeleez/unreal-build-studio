import React from "react";
import { Upload } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { PipelineActionMode } from "../../types/models";
import {
  formatConfigurationsLabel,
  getSelectedConfigurations,
  resolveQuickBuildPlatform,
} from "../../utils/buildConfigurations";
import { findLatestUploadableBuild } from "../../utils/uploadSource";
import { BrandIconSteamMono, PlatformBrandIcon } from "../BrandIcons";
import { ForgeButton } from "../ForgeUI";
import type { ProjectSlotProps } from "../hub/hubProject";

/** What a project can do in one click. */
export const ProjectRunBar: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  const { history, isRunning, buildQueue, openSurface, showToast, startPipeline } = useWorkspace();
  const { profile } = project;

  const platform = resolveQuickBuildPlatform(profile.unrealConfig);
  const summary = `${platform === "Win64" ? "Windows" : platform} · ${formatConfigurationsLabel(
    getSelectedConfigurations(profile.unrealConfig)
  )}`;
  const steamReady = Boolean(profile.steamConfig.appId.trim());
  const uploadable = findLatestUploadableBuild(history, profile.id);

  const run = async (mode: PipelineActionMode, sourceDir: string | null = null) => {
    if (!isRunning) {
      await startPipeline(mode, sourceDir, profile);
      return;
    }
    try {
      await buildQueue.enqueue([{ profileId: profile.id, mode }]);
      showToast(t(`${project.displayName} entrou na fila.`, `${project.displayName} was queued.`));
    } catch (e) {
      showToast(String(e));
    }
  };

  const runWithSteam = (mode: PipelineActionMode, sourceDir: string | null = null) => {
    if (steamReady) void run(mode, sourceDir);
    else openSurface("steam", { profileId: profile.id });
  };

  return (
    <div className="flex flex-wrap items-center gap-[8px]">
      <ForgeButton
        variant="primary"
        title={t(`Gerar build · ${summary}`, `Build · ${summary}`)}
        onClick={() => void run("unreal_only")}
      >
        <PlatformBrandIcon platform={platform} className="w-[14px] h-[14px]" />
        Build
      </ForgeButton>
      <ForgeButton
        title={t(`Gerar build e enviar · ${summary}`, `Build and upload · ${summary}`)}
        onClick={() => runWithSteam("full_pipeline")}
      >
        <BrandIconSteamMono className="w-[14px] h-[14px]" />
        Build + Steam
      </ForgeButton>
      <ForgeButton
        variant="ghost"
        disabled={steamReady && !uploadable}
        title={
          steamReady && !uploadable
            ? t("Nenhuma build pronta para enviar", "No finished build to upload")
            : t("Enviar a última build para a Steam", "Upload the last build to Steam")
        }
        onClick={() => runWithSteam("steam_only", uploadable?.outputPath ?? null)}
      >
        <Upload className="w-[14px] h-[14px]" />
        {t("Só Steam", "Steam only")}
      </ForgeButton>
    </div>
  );
};
