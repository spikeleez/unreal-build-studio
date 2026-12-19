import React, { useRef, useState } from "react";
import { Check, ChevronDown, Package, Play, Rocket } from "lucide-react";
import { BrandIconSteamMono } from "./BrandIcons";
import { ForgePopover } from "./ForgePopover";
import type { BuildWorkflowMode } from "../app/hooks/useBuildWorkflow";
import { useI18n } from "../i18n";
import type { BuildProfile } from "../types/models";
import {
  formatConfigurationsLabel,
  getSelectedConfigurations,
  resolveQuickBuildPlatform,
} from "../utils/buildConfigurations";

interface WorkflowChoice {
  id: BuildWorkflowMode;
  pt: string;
  en: string;
  descPt: string;
  descEn: string;
  icon: React.ReactNode;
}

const WORKFLOW_CHOICES: readonly WorkflowChoice[] = [
  {
    id: "full_pipeline",
    pt: "Build + enviar pra Steam",
    en: "Build + upload to Steam",
    descPt: "Compila, empacota e envia para a branch Steam configurada.",
    descEn: "Builds, packages and uploads to the configured Steam branch.",
    icon: <Rocket className="w-[15px] h-[15px]" />,
  },
  {
    id: "unreal_only",
    pt: "Só build",
    en: "Build only",
    descPt: "Compila e empacota localmente, sem Steam.",
    descEn: "Builds and packages locally, no Steam.",
    icon: <Package className="w-[15px] h-[15px]" />,
  },
  {
    id: "steam_only",
    pt: "Só enviar pra Steam",
    en: "Steam upload only",
    descPt: "Envia uma build pronta. Você escolhe a pasta na aba Build.",
    descEn: "Uploads a packaged build. Pick the folder on the Build tab.",
    icon: <BrandIconSteamMono className="w-[15px] h-[15px]" />,
  },
];

export interface ProjectBuildButtonProps {
  profile: BuildProfile;
  workflow: BuildWorkflowMode;
  isRunning: boolean;
  onSelectWorkflow: (mode: BuildWorkflowMode) => void;
  onStartBuild: () => void;
  onOpenBuildScreen: () => void;
}

/** Split button: the main part runs the selected workflow, the arrow picks the workflow. */
export const ProjectBuildButton: React.FC<ProjectBuildButtonProps> = ({
  profile,
  workflow,
  isRunning,
  onSelectWorkflow,
  onStartBuild,
  onOpenBuildScreen,
}) => {
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);

  const platform = resolveQuickBuildPlatform(profile.unrealConfig);
  const platformLabel = platform === "Win64" ? "Windows" : platform;
  const configLabel = formatConfigurationsLabel(getSelectedConfigurations(profile.unrealConfig));
  const steamConfigured = Boolean(profile.steamConfig.appId.trim());
  const uploadsToSteam = workflow === "full_pipeline" && steamConfigured && platform !== "Android";

  const mainLabel =
    workflow === "steam_only"
      ? t("Enviar pra Steam…", "Upload to Steam…")
      : uploadsToSteam
        ? t("Build + Steam", "Build + Steam")
        : t("Só build", "Build only");

  const mainTitle =
    workflow === "steam_only"
      ? t(
          "Abre a aba Build para escolher a pasta da build pronta e enviar.",
          "Opens the Build tab to pick the packaged build folder and upload it."
        )
      : workflow === "full_pipeline" && !uploadsToSteam
        ? t(
            platform === "Android"
              ? "Android não envia para a Steam: esta build só compila."
              : "Sem App ID da Steam configurado: esta build só compila. Configure na aba Steam.",
            platform === "Android"
              ? "Android does not upload to Steam: this build only compiles."
              : "No Steam App ID configured: this build only compiles. Set it on the Steam tab."
          )
        : t(
            `Iniciar agora · ${platformLabel} · ${configLabel}`,
            `Start now · ${platformLabel} · ${configLabel}`
          );

  const handleMainClick = () => {
    if (workflow === "steam_only") {
      onOpenBuildScreen();
      return;
    }
    onStartBuild();
  };

  return (
    <div ref={anchorRef} className="flex items-center shrink-0">
      <button
        type="button"
        disabled={isRunning}
        onClick={handleMainClick}
        title={isRunning ? t("Já existe uma build em execução.", "A build is already running.") : mainTitle}
        className="h-[30px] pl-[12px] pr-[10px] rounded-l-[9px] forge-btn-primary text-[12px] font-semibold flex items-center gap-[6px] cursor-pointer hover:brightness-105 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <Play className="w-[12.5px] h-[12.5px]" />
        <span>{mainLabel}</span>
        <span className="font-mono text-[10.5px] opacity-80">{platform}</span>
      </button>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        title={t("Escolher o que a build faz", "Choose what the build does")}
        onClick={() => setMenuOpen((prev) => !prev)}
        className="h-[30px] w-[28px] rounded-r-[9px] forge-btn-primary border-l border-black/15 flex items-center justify-center cursor-pointer hover:brightness-105 transition-all"
      >
        <ChevronDown className="w-[13px] h-[13px]" />
      </button>

      <ForgePopover
        open={menuOpen}
        anchorRef={anchorRef}
        onClose={() => setMenuOpen(false)}
        align="end"
        width={320}
        offset={6}
        role="menu"
        className="p-[6px] flex flex-col gap-[3px]"
      >
        {WORKFLOW_CHOICES.map((choice) => {
          const selected = choice.id === workflow;
          return (
            <button
              key={choice.id}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              onClick={() => {
                onSelectWorkflow(choice.id);
                setMenuOpen(false);
              }}
              className={`w-full text-left rounded-[9px] px-[10px] py-[8px] flex items-start gap-[10px] cursor-pointer transition-colors ${
                selected
                  ? "bg-[var(--profile-tint)] text-[var(--label-primary)]"
                  : "hover:bg-[var(--fill-hover)] text-[var(--label-primary)]"
              }`}
            >
              <span className="mt-[1px] text-[var(--profile-ink)] shrink-0">{choice.icon}</span>
              <span className="flex flex-col gap-[2px] min-w-0 flex-1">
                <span className="text-[12.5px] font-semibold">{t(choice.pt, choice.en)}</span>
                <span className="text-[11px] leading-[14px] text-[var(--label-secondary)]">
                  {t(choice.descPt, choice.descEn)}
                </span>
              </span>
              {selected && <Check className="w-[14px] h-[14px] mt-[2px] text-[var(--profile-ink)] shrink-0" />}
            </button>
          );
        })}
      </ForgePopover>
    </div>
  );
};
