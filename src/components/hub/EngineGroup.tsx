import React from "react";
import { Plus } from "lucide-react";
import { useI18n } from "../../i18n";
import { countOf } from "../../utils/plural";
import { BrandIconUnreal } from "../BrandIcons";
import { EmptyGroupButton, HubGroupSection } from "./HubGroupSection";
import type { HubProject } from "./hubProject";
import { ProjectCard } from "./ProjectCard";

export interface EngineGroupProps {
  title: string;
  detail: string;
  projects: HubProject[];
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  menu: React.ReactNode;
  onAddGame?: () => void;
  onRemoveProject: (project: HubProject) => void;
}

export const EngineGroup: React.FC<EngineGroupProps> = ({
  title,
  detail,
  projects,
  collapsed,
  onCollapsedChange,
  menu,
  onAddGame,
  onRemoveProject,
}) => {
  const { t } = useI18n();
  const count = t(
    countOf(projects.length, "projeto", "projetos"),
    countOf(projects.length, "project", "projects")
  );
  const running = projects.some((p) => p.isRunning);

  return (
    <HubGroupSection
      icon={<BrandIconUnreal className="w-[15px] h-[15px]" />}
      title={title}
      detail={detail}
      summary={collapsed && running ? `${count} · ${t("build em andamento", "build running")}` : count}
      collapsed={collapsed}
      onCollapsedChange={onCollapsedChange}
      menu={menu}
    >
      {projects.map((project) => (
        <ProjectCard
          key={project.profile.id}
          project={project}
          onRemove={() => onRemoveProject(project)}
        />
      ))}
      {projects.length === 0 && onAddGame && (
        <EmptyGroupButton icon={<Plus className="w-[15px] h-[15px]" />} onClick={onAddGame}>
          {t("Adicionar jogo", "Add a game")}
        </EmptyGroupButton>
      )}
    </HubGroupSection>
  );
};
