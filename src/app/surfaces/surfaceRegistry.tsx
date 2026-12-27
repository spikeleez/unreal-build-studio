import type React from "react";
import {
  Bell,
  CalendarClock,
  FolderOutput,
  GitBranch,
  History,
  Layers,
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
import { SequenceSurface } from "../../components/run/SequenceSurface";
import { ReleaseNotesSurface } from "../../components/settings/ReleaseNotesSurface";
import { SettingsSurface } from "../../components/settings/SettingsSurface";
import { SteamSurface } from "../../components/steam/SteamSurface";
import { UnrealSurface } from "../../components/unreal/UnrealSurface";
import { VersionSurface } from "../../components/version/VersionSurface";
import type { SurfaceId, SurfaceProps } from "./surfaceTypes";

export type SurfacePresentation = "window" | "panel";

export interface SurfaceDefinition<K extends SurfaceId> {
  component: React.FC<SurfaceProps<K>>;
  presentation: SurfacePresentation;
  /** Edits the active project, so its header shows which one. */
  projectScoped: boolean;
  title: { pt: string; en: string };
  icon: React.FC<{ className?: string }>;
  /** Widest size in px. It shrinks with the window. */
  width: number;
}

export type SurfaceRegistry = { [K in SurfaceId]: SurfaceDefinition<K> };

export const SURFACE_REGISTRY: SurfaceRegistry = {
  activity: {
    component: ActivitySurface,
    presentation: "panel",
    projectScoped: false,
    title: { pt: "Atividade", en: "Activity" },
    icon: History,
    width: 480,
  },
  console: {
    component: ConsoleSurface,
    presentation: "panel",
    projectScoped: false,
    title: { pt: "Console", en: "Console" },
    icon: SquareTerminal,
    width: 680,
  },
  destination: {
    component: DestinationSurface,
    presentation: "window",
    projectScoped: true,
    title: { pt: "Destino das builds", en: "Build destination" },
    icon: FolderOutput,
    width: 720,
  },
  git: {
    component: GitSurface,
    presentation: "window",
    projectScoped: true,
    title: { pt: "Git", en: "Git" },
    icon: GitBranch,
    width: 760,
  },
  notifications: {
    component: NotificationsSurface,
    presentation: "window",
    projectScoped: true,
    title: { pt: "Notificações", en: "Notifications" },
    icon: Bell,
    width: 720,
  },
  release_notes: {
    component: ReleaseNotesSurface,
    presentation: "window",
    projectScoped: false,
    title: { pt: "Novidades", en: "What's new" },
    icon: Sparkles,
    width: 680,
  },
  schedule: {
    component: ScheduleSurface,
    presentation: "window",
    projectScoped: false,
    title: { pt: "Agendamento", en: "Schedule" },
    icon: CalendarClock,
    width: 640,
  },
  sequence: {
    component: SequenceSurface,
    presentation: "window",
    projectScoped: true,
    title: { pt: "Sequência de builds", en: "Build sequence" },
    icon: Layers,
    width: 720,
  },
  settings: {
    component: SettingsSurface,
    presentation: "window",
    projectScoped: false,
    title: { pt: "Ajustes", en: "Settings" },
    icon: Settings,
    width: 760,
  },
  steam: {
    component: SteamSurface,
    presentation: "window",
    projectScoped: true,
    title: { pt: "Steam", en: "Steam" },
    icon: BrandIconSteamMono,
    width: 760,
  },
  unreal: {
    component: UnrealSurface,
    presentation: "window",
    projectScoped: true,
    title: { pt: "Configurar projeto", en: "Configure project" },
    icon: BrandIconUnreal,
    width: 760,
  },
  version: {
    component: VersionSurface,
    presentation: "window",
    projectScoped: true,
    title: { pt: "Versão", en: "Version" },
    icon: Tag,
    width: 720,
  },
};
