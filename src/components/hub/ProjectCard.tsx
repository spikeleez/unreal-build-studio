import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { GeneratedCoverPalette } from "../../utils/projectCover";
import { ProjectDestinationChip } from "../destination/ProjectDestinationChip";
import { ForgeCheckbox } from "../ForgeUI";
import { ProjectBranchChip } from "../git/ProjectBranchChip";
import { useMotionTokens } from "../motion/MotionPreference";
import { ProjectAccentProvider, useCoverAccent, useProjectAccentProps } from "../ProjectAccent";
import { ProjectRunBar } from "../run/ProjectRunBar";
import { ProjectSteamChip } from "../steam/ProjectSteamChip";
import { ProjectVersionChip } from "../version/ProjectVersionChip";
import { CppCompileStrip } from "./CppCompileStrip";
import type { ProjectSlotProps } from "./hubProject";
import { ProjectCover } from "./ProjectCover";
import { ProjectEngineLink } from "./ProjectEngineLink";
import { ProjectLivePanel } from "./ProjectLivePanel";
import { ProjectMenu } from "./ProjectMenu";
import { ProjectStatusLine } from "./ProjectStatusLine";
import { ProjectTools } from "./ProjectTools";
import { useProjectLaunchers } from "./useProjectLaunchers";

export interface ProjectCardProps extends ProjectSlotProps {
  palette: GeneratedCoverPalette;
  onRemove: () => void;
  /** Set while the user is selecting several projects. */
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
}

const CardContent: React.FC<ProjectCardProps> = ({
  project,
  palette,
  onRemove,
  selected = false,
  onSelectedChange,
}) => {
  const { t } = useI18n();
  const { cppCompileByProfile, dismissCppCompile } = useWorkspace();
  const accent = useProjectAccentProps();
  const motionTokens = useMotionTokens();
  const launchers = useProjectLaunchers(project);
  const { profile } = project;
  const compile = cppCompileByProfile[profile.id] ?? null;
  const compilingCpp = Boolean(compile && !compile.done);

  return (
    <article
      aria-label={project.displayName}
      className={`@container relative rounded-[18px] border overflow-hidden transition-colors duration-200 ${
        accent.className
      } ${
        project.isRunning || selected
          ? "border-[var(--profile-border)] bg-[var(--profile-soft)]"
          : "border-[var(--divider)] bg-[var(--fill-tertiary)] hover:border-[var(--divider-strong)]"
      }`}
      style={accent.style}
    >
      <ProjectCover
        thumbnailUrl={project.thumbnailUrl}
        projectName={project.displayName}
        palette={palette}
      />
      <div className="relative pl-[196px] @max-[760px]:pl-[116px] @max-[560px]:pl-[84px] pr-[14px] pt-[12px] pb-[14px] flex flex-col gap-[11px]">
        <div className="flex items-center gap-[10px] min-w-0">
          {onSelectedChange && (
            <ForgeCheckbox
              checked={selected}
              onChange={onSelectedChange}
              ariaLabel={t(`Selecionar ${project.displayName}`, `Select ${project.displayName}`)}
            />
          )}
          <h3
            title={profile.uprojectPath}
            className="m-0 min-w-0 flex-1 truncate text-[17px] leading-[24px] font-semibold tracking-[-0.01em] text-[var(--label-primary)]"
          >
            {project.displayName}
          </h3>
          <div className="shrink-0 flex items-center gap-[2px]">
            <ProjectTools project={project} launchers={launchers} compilingCpp={compilingCpp} />
            <ProjectMenu
              project={project}
              compilingCpp={compilingCpp}
              onCompileCpp={() => void launchers.compileCpp()}
              onRemove={onRemove}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-[6px] min-w-0">
          {project.gitRoot && <ProjectBranchChip project={project} />}
          <ProjectVersionChip project={project} />
          <ProjectSteamChip project={project} />
          <ProjectDestinationChip project={project} />
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {project.isRunning ? (
            <motion.div key="live" {...motionTokens.swap}>
              <ProjectLivePanel project={project} />
            </motion.div>
          ) : (
            <motion.div
              key="idle"
              {...motionTokens.swap}
              className="flex flex-wrap items-center justify-between gap-x-[16px] gap-y-[10px] min-w-0"
            >
              {project.engine ? (
                <ProjectRunBar project={project} />
              ) : (
                <ProjectEngineLink project={project} />
              )}
              <ProjectStatusLine project={project} />
            </motion.div>
          )}
        </AnimatePresence>

        {compile && (
          <CppCompileStrip compile={compile} onDismiss={() => dismissCppCompile(profile.id)} />
        )}
      </div>
    </article>
  );
};

export const ProjectCard: React.FC<ProjectCardProps> = (props) => {
  const accent = useCoverAccent(props.project.thumbnailUrl, props.palette);
  return (
    <ProjectAccentProvider accent={accent}>
      <CardContent {...props} />
    </ProjectAccentProvider>
  );
};
