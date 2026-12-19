import type React from "react";
import { GitBranch, LayoutDashboard, Play, Share2, Tag } from "lucide-react";
import type { ScreenId } from "../components/ForgeUI";
import { BrandIconSteamMono, BrandIconUnreal } from "../components/BrandIcons";
import { readRememberedState, writeRememberedState } from "../hooks/useRememberedState";

export type ProjectSectionId =
  | "overview"
  | "build"
  | "unreal"
  | "git"
  | "steam"
  | "version"
  | "export";

export interface ProjectPageDef {
  screen: ScreenId;
  pt: string;
  en: string;
}

/** Sections of the same group are listed together; groups are split by a divider. */
export type ProjectSectionGroup = "workspace" | "configuration" | "sharing";

export interface ProjectSectionDef {
  id: ProjectSectionId;
  pt: string;
  en: string;
  group: ProjectSectionGroup;
  icon: React.FC<{ className?: string }>;
  pages: readonly ProjectPageDef[];
  /** Screens that belong to the section without having a sub-tab of their own. */
  innerScreens?: readonly ScreenId[];
}

export const PROJECT_SECTIONS: readonly ProjectSectionDef[] = [
  {
    id: "overview",
    pt: "Visão geral",
    en: "Overview",
    group: "workspace",
    icon: LayoutDashboard,
    pages: [{ screen: "project_overview", pt: "Visão geral", en: "Overview" }],
  },
  {
    id: "build",
    pt: "Build",
    en: "Build",
    group: "workspace",
    icon: Play,
    pages: [{ screen: "platform_build", pt: "Build", en: "Build" }],
  },
  {
    id: "unreal",
    pt: "Unreal",
    en: "Unreal",
    group: "configuration",
    icon: BrandIconUnreal,
    pages: [
      { screen: "project_unreal", pt: "Essencial", en: "Essentials" },
      { screen: "unreal", pt: "Engine e configurações", en: "Engine & configurations" },
      { screen: "maps", pt: "Mapas", en: "Maps" },
      { screen: "advanced", pt: "Avançado", en: "Advanced" },
      { screen: "output", pt: "Saída e disco", en: "Output & disk" },
    ],
  },
  {
    id: "git",
    pt: "Git",
    en: "Git",
    group: "configuration",
    icon: GitBranch,
    pages: [
      { screen: "project_git", pt: "Essencial", en: "Essentials" },
      { screen: "source", pt: "Checkout e origem", en: "Checkout & source" },
    ],
  },
  {
    id: "steam",
    pt: "Steam",
    en: "Steam",
    group: "configuration",
    icon: BrandIconSteamMono,
    pages: [
      { screen: "project_steam", pt: "Essencial", en: "Essentials" },
      { screen: "steam", pt: "Conta e destino", en: "Account & target" },
      { screen: "depots", pt: "Depots", en: "Depots" },
    ],
    innerScreens: ["steam_guard"],
  },
  {
    id: "version",
    pt: "Versionamento",
    en: "Versioning",
    group: "configuration",
    icon: Tag,
    pages: [
      { screen: "project_version", pt: "Essencial", en: "Essentials" },
      { screen: "version", pt: "Detalhes da versão", en: "Version details" },
    ],
  },
  {
    id: "export",
    pt: "Exportar perfil",
    en: "Export profile",
    group: "sharing",
    icon: Share2,
    pages: [{ screen: "export_config", pt: "Exportar", en: "Export" }],
  },
];

const DEFAULT_PROJECT_SCREEN: ScreenId = "project_overview";

const PROJECT_SCREEN_ORDER: readonly ScreenId[] = PROJECT_SECTIONS.flatMap((section) => [
  ...section.pages.map((page) => page.screen),
  ...(section.innerScreens ?? []),
]);

export const PROJECT_SCOPED_SCREENS: ReadonlySet<ScreenId> = new Set(PROJECT_SCREEN_ORDER);

export function projectScreenIndex(screen: ScreenId): number {
  return PROJECT_SCREEN_ORDER.indexOf(screen);
}

export function findProjectSection(screen: ScreenId): ProjectSectionDef | null {
  return (
    PROJECT_SECTIONS.find(
      (section) =>
        section.pages.some((page) => page.screen === screen) ||
        Boolean(section.innerScreens?.includes(screen))
    ) ?? null
  );
}

const sectionMemoryKey = (sectionId: ProjectSectionId) => `projectPage.section.${sectionId}`;
const LAST_PROJECT_SCREEN_KEY = "projectPage.lastScreen";

/** Records the page so returning to its section or to the project lands on it again. */
export function rememberProjectScreen(screen: ScreenId): void {
  const section = findProjectSection(screen);
  if (!section || !section.pages.some((page) => page.screen === screen)) return;
  writeRememberedState(sectionMemoryKey(section.id), screen);
  writeRememberedState(LAST_PROJECT_SCREEN_KEY, screen);
}

export function resolveSectionEntryScreen(section: ProjectSectionDef): ScreenId {
  const remembered = readRememberedState<ScreenId>(sectionMemoryKey(section.id));
  if (remembered && section.pages.some((page) => page.screen === remembered)) {
    return remembered;
  }
  return section.pages[0].screen;
}

export function resolveProjectEntryScreen(): ScreenId {
  return readRememberedState<ScreenId>(LAST_PROJECT_SCREEN_KEY) ?? DEFAULT_PROJECT_SCREEN;
}
