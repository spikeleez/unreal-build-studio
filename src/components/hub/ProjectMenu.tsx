import React, { useRef, useState } from "react";
import {
  Bell,
  CalendarClock,
  Cpu,
  Download,
  FolderOutput,
  GitBranch,
  MoreHorizontal,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceId } from "../../app/surfaces/surfaceTypes";
import { useI18n } from "../../i18n";
import { BrandIconSteamMono } from "../BrandIcons";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeMenu, type ForgeMenuGroup } from "../ForgeMenu";
import type { ProjectSlotProps } from "./hubProject";

export interface ProjectMenuProps extends ProjectSlotProps {
  compilingCpp: boolean;
  onCompileCpp: () => void;
  onRemove: () => void;
}

/** Everything of a project that is not on its card. */
export const ProjectMenu: React.FC<ProjectMenuProps> = ({
  project,
  compilingCpp,
  onCompileCpp,
  onRemove,
}) => {
  const { t } = useI18n();
  const { openSurface, exportProfile, saveProjectToRepo, resetProjectToRepo } = useWorkspace();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { profile } = project;

  const openFor = (id: SurfaceId) => () => openSurface(id, { profileId: profile.id });

  const groups: ForgeMenuGroup[] = [
    [
      {
        id: "unreal",
        label: t("Configurar projeto", "Configure project"),
        icon: <SlidersHorizontal className="w-[15px] h-[15px]" />,
        onSelect: openFor("unreal"),
      },
      {
        id: "steam",
        label: "Steam",
        icon: <BrandIconSteamMono className="w-[15px] h-[15px]" />,
        onSelect: openFor("steam"),
      },
      {
        id: "git",
        label: "Git",
        icon: <GitBranch className="w-[15px] h-[15px]" />,
        onSelect: openFor("git"),
      },
      {
        id: "destination",
        label: t("Destino das builds", "Build destination"),
        icon: <FolderOutput className="w-[15px] h-[15px]" />,
        onSelect: openFor("destination"),
      },
      {
        id: "notifications",
        label: t("Notificações", "Notifications"),
        icon: <Bell className="w-[15px] h-[15px]" />,
        onSelect: openFor("notifications"),
      },
      {
        id: "schedule",
        label: t("Agendar build", "Schedule a build"),
        icon: <CalendarClock className="w-[15px] h-[15px]" />,
        onSelect: openFor("schedule"),
      },
    ],
    [
      {
        id: "compile",
        label: compilingCpp ? t("Compilando C++…", "Compiling C++…") : t("Compilar C++", "Compile C++"),
        icon: <Cpu className="w-[15px] h-[15px]" />,
        disabled: compilingCpp || !project.engine,
        onSelect: onCompileCpp,
      },
      {
        id: "export",
        label: t("Exportar configuração", "Export configuration"),
        icon: <Download className="w-[15px] h-[15px]" />,
        onSelect: () => void exportProfile(profile),
      },
      {
        id: "save-repo",
        label: t("Salvar padrão no repositório", "Save default to the repository"),
        icon: <Save className="w-[15px] h-[15px]" />,
        onSelect: () => void saveProjectToRepo(profile),
      },
      ...(project.hasRepoConfig
        ? [
            {
              id: "reset-repo",
              label: t("Usar padrão do repositório", "Use the repository default"),
              icon: <RotateCcw className="w-[15px] h-[15px]" />,
              onSelect: () => void resetProjectToRepo(profile),
            },
          ]
        : []),
    ],
    [
      {
        id: "remove",
        label: t("Remover do Hub", "Remove from the Hub"),
        icon: <Trash2 className="w-[15px] h-[15px]" />,
        tone: "danger",
        disabled: project.isRunning,
        onSelect: onRemove,
      },
    ],
  ];

  return (
    <>
      <ForgeIconButton
        ref={buttonRef}
        label={t("Mais opções", "More options")}
        active={open}
        ariaHasPopup="menu"
        onClick={() => setOpen((prev) => !prev)}
      >
        <MoreHorizontal className="w-[17px] h-[17px]" />
      </ForgeIconButton>
      <ForgeMenu
        open={open}
        anchorRef={buttonRef}
        onClose={() => setOpen(false)}
        label={project.displayName}
        width={256}
        groups={groups}
      />
    </>
  );
};
