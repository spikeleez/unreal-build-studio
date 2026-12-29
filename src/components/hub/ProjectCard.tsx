import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { useWorkspace } from "../../app/AppControllerContext";
import type { GeneratedCoverPalette } from "../../utils/projectCover";
import { ProjectDestinationChip } from "../destination/ProjectDestinationChip";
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
}

const CardContent: React.FC<ProjectCardProps> = ({
  project,
  palette,
  onRemove,
}) => {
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
        project.isRunning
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
      <div className="relative pl-[212px] @max-[960px]:pl-[180px] @max-[760px]:pl-[148px] @max-[560px]:pl-[84px] pr-[22px] py-[24px] flex flex-col gap-[20px] @max-[960px]:py-[18px] @max-[960px]:gap-[16px]">
        <div className="flex @max-[960px]:flex-wrap items-start gap-x-[12px] gap-y-[10px] min-w-0">
          <div className="min-w-0 flex-1 flex @max-[960px]:contents flex-wrap items-center gap-x-[12px] gap-y-[6px]">
            <h3
              title={profile.uprojectPath}
              className="m-0 min-w-0 @max-[960px]:flex-1 truncate text-[18px] leading-[30px] font-semibold tracking-[-0.01em] text-[var(--label-primary)]"
            >
              {project.displayName}
            </h3>
            <div className="min-w-0 @max-[960px]:order-last @max-[960px]:basis-full flex flex-wrap items-center gap-[6px]">
              {project.gitRoot && <ProjectBranchChip project={project} />}
              <ProjectVersionChip project={project} />
              <ProjectSteamChip project={project} />
              <ProjectDestinationChip project={project} />
            </div>
          </div>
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

        <AnimatePresence mode="wait" initial={false}>
          {project.isRunning ? (
            <motion.div key="live" {...motionTokens.swap}>
              <ProjectLivePanel project={project} />
            </motion.div>
          ) : (
            <motion.div
              key="idle"
              {...motionTokens.swap}
              className="flex flex-wrap items-center justify-between gap-x-[16px] gap-y-[8px] min-w-0"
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
