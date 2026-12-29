import type React from "react";
import {
  Bell,
  CalendarClock,
  FolderOutput,
  GitBranch,
  History,
  Layers,
  Puzzle,
  Settings,
  Sparkles,
  SquareTerminal,
  Tag,
} from "lucide-react";
import { ActivitySurface } from "../../components/activity/ActivitySurface";
import { ConsoleSurface } from "../../components/console/ConsoleSurface";
import { ScheduleSurface } from "../../components/schedule/ScheduleSurface";
import { BrandIconSteamMono, BrandIconUnreal } from "../../components/BrandIcons";
import { DestinationSurface } from "../../components/destination/DestinationSurface";
import { GitSurface } from "../../components/git/GitSurface";
import { NotificationsSurface } from "../../components/notifications/NotificationsSurface";
import { PluginSurface } from "../../components/plugins/PluginSurface";
import { SequenceSurface } from "../../components/run/SequenceSurface";
import { ReleaseNotesSurface } from "../../components/settings/ReleaseNotesSurface";
import { SettingsSurface } from "../../components/settings/SettingsSurface";
import { SteamSurface } from "../../components/steam/SteamSurface";
import { UnrealSurface } from "../../components/unreal/UnrealSurface";
import { VersionSurface } from "../../components/version/VersionSurface";
import type { SurfaceId, SurfaceProps } from "./surfaceTypes";

export type SurfacePresentation = "window" | "panel";
export type SurfaceScope = "app" | "project" | "plugin";

export interface SurfaceDefinition<K extends SurfaceId> {
  component: React.FC<SurfaceProps<K>>;
  presentation: SurfacePresentation;
  /** What the surface edits. A project or a plugin has its image and name in the header. */
  scope: SurfaceScope;
  title: { pt: string; en: string };
  icon: React.FC<{ className?: string }>;
  /** Widest size in px. It shrinks with the window. */
  width: number;
  /**
   * Fixed height in px, for a window made of sections that open in place, so it stays still while they
   * do. Without it the window follows its content. It shrinks with the app window too.
   */
  height?: number;
}

export type SurfaceRegistry = { [K in SurfaceId]: SurfaceDefinition<K> };

export const SURFACE_REGISTRY: SurfaceRegistry = {
  activity: {
    component: ActivitySurface,
    presentation: "panel",
    scope: "app",
    title: { pt: "Atividade", en: "Activity" },
    icon: History,
    width: 480,
  },
  console: {
    component: ConsoleSurface,
    presentation: "panel",
    scope: "app",
    title: { pt: "Console", en: "Console" },
    icon: SquareTerminal,
    width: 680,
  },
  destination: {
    component: DestinationSurface,
    presentation: "window",
    scope: "project",
    title: { pt: "Destino das builds", en: "Build destination" },
    icon: FolderOutput,
    width: 720,
  },
  git: {
    component: GitSurface,
    presentation: "window",
    scope: "project",
    title: { pt: "Git", en: "Git" },
    icon: GitBranch,
    width: 760,
  },
  notifications: {
    component: NotificationsSurface,
    presentation: "window",
    scope: "project",
    title: { pt: "Notificações", en: "Notifications" },
    icon: Bell,
    width: 720,
  },
  plugin: {
    component: PluginSurface,
    presentation: "window",
    scope: "plugin",
    title: { pt: "Opções do pacote", en: "Package options" },
    icon: Puzzle,
    width: 640,
  },
  release_notes: {
    component: ReleaseNotesSurface,
    presentation: "window",
    scope: "app",
    title: { pt: "Novidades", en: "What's new" },
    icon: Sparkles,
    width: 680,
  },
  schedule: {
    component: ScheduleSurface,
    presentation: "window",
    scope: "app",
    title: { pt: "Agendamento", en: "Schedule" },
    icon: CalendarClock,
    width: 640,
  },
  sequence: {
    component: SequenceSurface,
    presentation: "window",
    scope: "project",
    title: { pt: "Sequência de builds", en: "Build sequence" },
    icon: Layers,
    width: 720,
  },
  settings: {
    component: SettingsSurface,
    presentation: "window",
    scope: "app",
    title: { pt: "Ajustes", en: "Settings" },
    icon: Settings,
    width: 760,
    height: 720,
  },
  steam: {
    component: SteamSurface,
    presentation: "window",
    scope: "project",
    title: { pt: "Steam", en: "Steam" },
    icon: BrandIconSteamMono,
    width: 760,
  },
  unreal: {
    component: UnrealSurface,
    presentation: "window",
    scope: "project",
    title: { pt: "Configurar projeto", en: "Configure project" },
    icon: BrandIconUnreal,
    width: 760,
  },
  version: {
    component: VersionSurface,
    presentation: "window",
    scope: "project",
    title: { pt: "Versão", en: "Version" },
    icon: Tag,
    width: 720,
  },
};
