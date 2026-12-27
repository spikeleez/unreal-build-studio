import React from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { Translate } from "../../app/types";
import { getAutoLiveBranch, isDefaultSteamBranch } from "../../utils/steamBranch";
import { resolveSteamReadiness, type SteamReadiness } from "../../utils/steamReadiness";
import type { SteamConfig } from "../../types/models";
import { BrandIconSteamMono } from "../BrandIcons";
import { ForgeChip, type ForgeChipTone } from "../ForgeChip";
import type { ProjectSlotProps } from "../hub/hubProject";

function readyLabel(config: SteamConfig, t: Translate): { text: string; title: string } {
  if (isDefaultSteamBranch(config.setLiveBranch)) {
    return {
      text: "default",
      title: t(
        "Envia para a Steam. A default é ativada no site do Steamworks.",
        "Uploads to Steam. The default branch is set live on the Steamworks site."
      ),
    };
  }
  const branch = getAutoLiveBranch(config);
  return branch
    ? {
        text: branch,
        title: t(`Envia e ativa na branch ${branch}.`, `Uploads and sets the ${branch} branch live.`),
      }
    : {
        text: "Steam",
        title: t("Envia sem ativar em nenhuma branch.", "Uploads without setting any branch live."),
      };
}

function chipTone(readiness: SteamReadiness | null): ForgeChipTone {
  if (readiness === null || readiness === "ready") return "default";
  return readiness === "not_configured" ? "muted" : "warning";
}

function pendingLabel(readiness: Exclude<SteamReadiness, "ready">, t: Translate): string {
  const labels: Record<Exclude<SteamReadiness, "ready">, string> = {
    not_configured: t("Configurar Steam", "Set up Steam"),
    sdk_missing: t("Falta o Steamworks SDK", "Steamworks SDK missing"),
    no_account: t("Conectar Steam", "Connect Steam"),
    disconnected: t("Conectar Steam", "Connect Steam"),
    expired: t("Reconectar Steam", "Reconnect Steam"),
    no_app_id: t("Falta o App ID", "App ID missing"),
    no_depot: t("Falta o depot", "Depot missing"),
  };
  return labels[readiness];
}

/** Shows where the next upload goes, or the one thing missing before it can happen. */
export const ProjectSteamChip: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  const { steamSessions, openSurface } = useWorkspace();
  const { id, steamConfig } = project.profile;
  const session = steamSessions.statusOf(id);
  const readiness = session ? resolveSteamReadiness(steamConfig, session) : null;

  const ready = readyLabel(steamConfig, t);
  const isPending = readiness !== null && readiness !== "ready";
  const text = isPending ? pendingLabel(readiness, t) : ready.text;

  return (
    <ForgeChip
      icon={<BrandIconSteamMono className="w-[13px] h-[13px]" />}
      tone={chipTone(readiness)}
      label={isPending ? text : ready.title}
      onClick={() => openSurface("steam", { profileId: id })}
    >
      {text}
    </ForgeChip>
  );
};
