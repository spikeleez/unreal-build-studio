import React from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { BrandIconSteamMono } from "../BrandIcons";
import { ForgeChip } from "../ForgeChip";
import type { ProjectSlotProps } from "../hub/hubProject";

export const ProjectSteamChip: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  const { openSurface } = useWorkspace();
  const { appId, setLiveBranch } = project.profile.steamConfig;
  const configured = Boolean(appId.trim());

  return (
    <ForgeChip
      icon={<BrandIconSteamMono className="w-[13px] h-[13px]" />}
      tone={configured ? "default" : "muted"}
      label={
        configured
          ? t(`Steam: app ${appId}`, `Steam: app ${appId}`)
          : t("Conectar à Steam", "Connect to Steam")
      }
      onClick={() => openSurface("steam", { profileId: project.profile.id })}
    >
      {configured ? setLiveBranch.trim() || appId : "Steam"}
    </ForgeChip>
  );
};
