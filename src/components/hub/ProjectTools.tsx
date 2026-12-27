import React from "react";
import { FolderOpen, Loader2 } from "lucide-react";
import { useI18n } from "../../i18n";
import type { IdeKind } from "../../types/models";
import {
  BrandIconGitBash,
  BrandIconRider,
  BrandIconUnreal,
  BrandIconVisualStudio,
  BrandIconVsCode,
  type BrandIconProps,
} from "../BrandIcons";
import { ForgeIconButton } from "../ForgeIconButton";
import type { ProjectSlotProps } from "./hubProject";
import type { ProjectLaunchers } from "./useProjectLaunchers";

const IDE_ICONS: Record<IdeKind, React.FC<BrandIconProps>> = {
  rider: BrandIconRider,
  visualstudio: BrandIconVisualStudio,
  vscode: BrandIconVsCode,
  custom: BrandIconVsCode,
};

export const ProjectTools: React.FC<
  ProjectSlotProps & { launchers: ProjectLaunchers; compilingCpp: boolean }
> = ({ project, launchers, compilingCpp }) => {
  const { t } = useI18n();
  return (
    <>
      <ForgeIconButton
        label={t("Abrir a pasta do projeto", "Open the project folder")}
        onClick={() => void launchers.openFolder()}
      >
        <FolderOpen className="w-[16px] h-[16px]" />
      </ForgeIconButton>
      <ForgeIconButton
        label={t("Abrir no Unreal Editor", "Open in Unreal Editor")}
        disabled={compilingCpp || !project.engine}
        onClick={() => void launchers.openEditor()}
      >
        {compilingCpp ? (
          <Loader2 className="w-[15px] h-[15px] animate-spin" />
        ) : (
          <BrandIconUnreal className="w-[16px] h-[16px]" />
        )}
      </ForgeIconButton>
      {launchers.ides.map((ide) => {
        const Icon = IDE_ICONS[ide.kind];
        return (
          <ForgeIconButton
            key={ide.id}
            label={t(`Abrir no ${ide.name}`, `Open in ${ide.name}`)}
            onClick={() => void launchers.openIde(ide)}
          >
            <Icon className="w-[16px] h-[16px]" />
          </ForgeIconButton>
        );
      })}
      {project.gitRoot && (
        <ForgeIconButton
          label={t("Abrir o Git Bash", "Open Git Bash")}
          onClick={() => void launchers.openGitBash()}
        >
          <BrandIconGitBash className="w-[16px] h-[16px]" />
        </ForgeIconButton>
      )}
    </>
  );
};
