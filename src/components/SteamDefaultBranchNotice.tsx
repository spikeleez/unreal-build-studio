import React from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink } from "lucide-react";
import { useI18n } from "../i18n";
import type { SteamConfig } from "../types/models";
import { isDefaultSteamBranch, steamBuildsUrl } from "../utils/steamBranch";
import { ForgeCallout } from "./ForgeUI";

export const SteamDefaultBranchNotice: React.FC<{ config: SteamConfig }> = ({ config }) => {
  const { t } = useI18n();
  if (!isDefaultSteamBranch(config.setLiveBranch)) return null;

  return (
    <ForgeCallout tone="yellow" className="flex flex-col items-start gap-[8px]">
      <span>
        {t(
          "A Steam não deixa ativar a branch default pelo upload. A build vai subir sem ficar ativa, e você a coloca na default pela página de builds do Steamworks.",
          "Steam does not let an upload set the default branch live. The build will be uploaded without going live, and you set it live on default from the Steamworks builds page."
        )}
      </span>
      {config.appId.trim() && (
        <button
          type="button"
          onClick={() => void openUrl(steamBuildsUrl(config.appId))}
          className="inline-flex items-center gap-[4px] font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
        >
          {t("Abrir página de builds", "Open builds page")}
          <ExternalLink className="w-[12px] h-[12px]" />
        </button>
      )}
    </ForgeCallout>
  );
};
