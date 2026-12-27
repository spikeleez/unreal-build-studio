import React from "react";
import { Plus } from "lucide-react";
import { useI18n } from "../../i18n";
import type { GeneratedCoverPalette } from "../../utils/projectCover";
import { BrandIconUnreal } from "../BrandIcons";
import { ForgeCheckbox } from "../ForgeUI";
import type { HubProject } from "./hubProject";
import type { ProjectSelection } from "./useProjectSelection";
import { ProjectCard } from "./ProjectCard";

export interface EngineGroupProps {
  title: string;
  detail: string;
  projects: HubProject[];
  palettes: Record<string, GeneratedCoverPalette>;
  selection: ProjectSelection;
  menu?: React.ReactNode;
  onAddGame?: () => void;
  onRemoveProject: (project: HubProject) => void;
}

export const EngineGroup: React.FC<EngineGroupProps> = ({
  title,
  detail,
  projects,
  palettes,
  selection,
  menu,
  onAddGame,
  onRemoveProject,
}) => {
  const { t } = useI18n();
  const ids = projects.map((p) => p.profile.id);

  return (
    <section aria-label={title} className="flex flex-col gap-[8px]">
      <header className="flex items-center gap-[9px] min-h-[30px] pl-[4px] pr-[15px]">
        {selection.active && projects.length > 0 && (
          <ForgeCheckbox
            checked={ids.every((id) => selection.isSelected(id))}
            onChange={(checked) => selection.toggle(ids, checked)}
            ariaLabel={t(`Selecionar todos da ${title}`, `Select all in ${title}`)}
          />
        )}
        <BrandIconUnreal className="w-[15px] h-[15px] shrink-0 text-[var(--label-secondary)]" />
        <h2 className="m-0 shrink-0 text-[13px] leading-[17px] font-semibold text-[var(--label-primary)]">
          {title}
        </h2>
        <span
          title={detail}
          className="min-w-0 flex-1 truncate text-[12px] leading-[16px] text-[var(--label-tertiary)]"
        >
          {detail}
        </span>
        {menu}
      </header>
      {projects.map((project) => (
        <ProjectCard
          key={project.profile.id}
          project={project}
          palette={palettes[project.profile.id]}
          onRemove={() => onRemoveProject(project)}
          selected={selection.isSelected(project.profile.id)}
          onSelectedChange={
            selection.active
              ? (checked) => selection.toggle([project.profile.id], checked)
              : undefined
          }
        />
      ))}
      {projects.length === 0 && onAddGame && (
        <button
          type="button"
          onClick={onAddGame}
          className="h-[64px] rounded-[18px] border border-dashed border-[var(--divider-strong)] flex items-center justify-center gap-[8px] text-[13px] leading-[17px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-tertiary)] cursor-pointer transition-colors"
        >
          <Plus className="w-[15px] h-[15px]" />
          {t("Adicionar jogo", "Add a game")}
        </button>
      )}
    </section>
  );
};
