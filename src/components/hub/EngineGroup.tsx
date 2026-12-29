import React, { useId } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight, Plus } from "lucide-react";
import { useI18n } from "../../i18n";
import { countOf } from "../../utils/plural";
import type { GeneratedCoverPalette } from "../../utils/projectCover";
import { BrandIconUnreal } from "../BrandIcons";
import { useMotionTokens } from "../motion/MotionPreference";
import type { HubProject } from "./hubProject";
import { ProjectCard } from "./ProjectCard";

export interface EngineGroupProps {
  title: string;
  detail: string;
  projects: HubProject[];
  palettes: Record<string, GeneratedCoverPalette>;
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
  palettes,
  collapsed,
  onCollapsedChange,
  menu,
  onAddGame,
  onRemoveProject,
}) => {
  const { t } = useI18n();
  const motionTokens = useMotionTokens();
  const contentId = useId();
  const count = t(
    countOf(projects.length, "projeto", "projetos"),
    countOf(projects.length, "project", "projects")
  );
  const running = projects.some((p) => p.isRunning);

  return (
    <section aria-label={title}>
      <header className="flex items-center gap-[9px] min-h-[30px] pr-[15px]">
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls={contentId}
          title={detail}
          onClick={() => onCollapsedChange(!collapsed)}
          className="min-w-0 flex-1 h-[30px] pl-[4px] pr-[8px] rounded-[9px] flex items-center gap-[9px] text-left cursor-pointer hover:bg-[var(--fill-tertiary)] transition-colors"
        >
          <ChevronRight
            className={`w-[14px] h-[14px] shrink-0 text-[var(--label-secondary)] transition-transform duration-200 ${
              collapsed ? "" : "rotate-90"
            }`}
          />
          <BrandIconUnreal className="w-[15px] h-[15px] shrink-0 text-[var(--label-secondary)]" />
          <h2 className="m-0 shrink-0 text-[13px] leading-[17px] font-semibold text-[var(--label-primary)]">
            {title}
          </h2>
          <span className="min-w-0 flex-1 truncate text-[12px] leading-[16px] text-[var(--label-tertiary)]">
            {detail}
          </span>
          <span className="shrink-0 text-[12px] leading-[16px] tabular-nums text-[var(--label-secondary)]">
            {collapsed && running ? `${count} · ${t("build em andamento", "build running")}` : count}
          </span>
        </button>
        {menu}
      </header>
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            id={contentId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={motionTokens.disclosure}
            className="overflow-hidden"
          >
            <div className="pt-[10px] flex flex-col gap-[12px]">
              {projects.map((project) => (
                <ProjectCard
                  key={project.profile.id}
                  project={project}
                  palette={palettes[project.profile.id]}
                  onRemove={() => onRemoveProject(project)}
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
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
