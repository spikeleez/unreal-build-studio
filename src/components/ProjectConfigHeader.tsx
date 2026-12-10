import React from "react";
import { ArrowLeft, Play } from "lucide-react";
import type { ScreenId } from "./ForgeUI";
import { ProjectCoverCard } from "./ProjectCoverCard";
import { resolveSingleProjectCoverPalette } from "../utils/projectCover";
import { useI18n } from "../i18n";
import { useAppControllerContext, useWorkspace } from "../app/AppControllerContext";
import { resolveEngineForProfile, formatVersionString } from "../utils/format";

export const PROJECT_SCOPED_SCREENS = new Set<ScreenId>([
  "source",
  "version",
  "unreal",
  "maps",
  "advanced",
  "output",
  "steam",
  "depots",
  "steam_guard",
  "export_config",
]);

interface ProjectTabDef {
  id: ScreenId;
  pt: string;
  en: string;
  matchScreens?: ScreenId[];
}

const PROJECT_TABS: ProjectTabDef[] = [
  { id: "unreal", pt: "Unreal & Build", en: "Unreal & Build", matchScreens: ["unreal", "advanced"] },
  { id: "maps", pt: "Mapas", en: "Maps" },
  { id: "source", pt: "Git & Branch", en: "Git & Branch" },
  { id: "version", pt: "Versionamento", en: "Versioning" },
  { id: "output", pt: "Saída", en: "Output" },
  { id: "steam", pt: "Steam", en: "Steam", matchScreens: ["steam", "steam_guard"] },
  { id: "depots", pt: "Depots", en: "Depots" },
  { id: "export_config", pt: "Exportar JSON", en: "Export JSON" },
];

export function projectTabIndex(screen: ScreenId): number {
  return PROJECT_TABS.findIndex((tab) =>
    tab.matchScreens ? tab.matchScreens.includes(screen) : tab.id === screen
  );
}

export const ProjectConfigHeader: React.FC<{ screen: ScreenId }> = ({ screen }) => {
  const { t } = useI18n();
  const { actions } = useAppControllerContext();
  const { engines, inspection, profile, profiles, setScreen } = useWorkspace();

  const matchedEngine = resolveEngineForProfile(
    profile,
    engines,
    inspection?.engineAssociation || ""
  );
  const displayName =
    inspection?.displayName || profile.name || t("Projeto sem nome", "Unnamed project");
  const versionStr = inspection?.iniProjectVersion || formatVersionString(profile);
  const thumbUrl = inspection?.thumbnailDataUrl || null;
  const palette = resolveSingleProjectCoverPalette(profile, profiles);

  const quickPlat: "Win64" | "Android" | "Linux" =
    profile.unrealConfig.platform === "Android" ||
    profile.unrealConfig.platform === "Linux"
      ? profile.unrealConfig.platform
      : "Win64";

  const handleSelectTab = (tabId: ScreenId) => {
    if (tabId === "export_config") {
      void actions.openExportProfile(profile);
      return;
    }
    setScreen(tabId);
  };

  return (
    <div className="shrink-0 border-b border-[var(--divider)] bg-[var(--fill-tertiary)] px-[24px] sm:px-[40px] py-[10px] flex flex-col gap-[10px]">
      <div className="flex items-center justify-between gap-[12px] flex-wrap">
        <div className="flex items-center gap-[10px] min-w-0">
          <button
            type="button"
            onClick={() => setScreen("overview")}
            className="h-[30px] px-[10px] rounded-[9px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] text-[12px] font-medium text-[var(--label-primary)] flex items-center gap-[6px] transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-[14px] h-[14px]" />
            <span>{t("Voltar ao Hub", "Back to Hub")}</span>
          </button>

          <span className="h-[18px] w-[1px] bg-[var(--divider)] shrink-0" />

          <ProjectCoverCard
            thumbnailUrl={thumbUrl}
            projectName={displayName}
            palette={palette}
            size="xs"
          />

          <div className="flex items-center gap-[8px] min-w-0">
            <span className="text-[13.5px] leading-[17px] font-bold text-[var(--label-primary)] truncate">
              {displayName}
            </span>
            <span className="hidden sm:inline px-[7px] py-[1px] rounded-[6px] bg-[var(--fill-primary)] border border-[var(--divider)] text-[10.5px] font-mono text-[var(--label-secondary)] shrink-0">
              {matchedEngine ? `UE ${matchedEngine.version}` : "UE"} · v{versionStr}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void actions.openPlatformBuild(profile, quickPlat)}
          className="h-[30px] px-[12px] rounded-[9px] forge-btn-primary text-[12px] font-semibold flex items-center gap-[6px] cursor-pointer hover:brightness-105 transition-all shrink-0"
        >
          <Play className="w-[12.5px] h-[12.5px]" />
          <span>{t("Ir para Build", "Open Build")}</span>
        </button>
      </div>

      {/* Horizontal Project Section Tabs */}
      <nav className="flex items-center gap-[6px] overflow-x-auto pb-[2px] -mb-[2px]">
        {PROJECT_TABS.map((tab) => {
          const isCurrent = tab.matchScreens
            ? tab.matchScreens.includes(screen)
            : screen === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectTab(tab.id)}
              className={`h-[30px] px-[11px] rounded-[8px] text-[12px] whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                isCurrent
                  ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                  : "text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-primary)]"
              }`}
            >
              {t(tab.pt, tab.en)}
            </button>
          );
        })}
      </nav>
    </div>
  );
};
