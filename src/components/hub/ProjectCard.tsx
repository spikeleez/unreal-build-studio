import React from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import { ProjectDestinationChip } from "../destination/ProjectDestinationChip";
import { ProjectBranchChip } from "../git/ProjectBranchChip";
import { ProjectRunBar } from "../run/ProjectRunBar";
import { ProjectSteamChip } from "../steam/ProjectSteamChip";
import { ProjectVersionChip } from "../version/ProjectVersionChip";
import { CppCompileStrip } from "./CppCompileStrip";
import { HubCard } from "./HubCard";
import type { ProjectSlotProps } from "./hubProject";
import { ProjectCover } from "./ProjectCover";
import { ProjectEngineLink } from "./ProjectEngineLink";
import { ProjectLivePanel } from "./ProjectLivePanel";
import { ProjectMenu } from "./ProjectMenu";
import { ProjectStatusLine } from "./ProjectStatusLine";
import { ProjectTools } from "./ProjectTools";
import { useProjectLaunchers } from "./useProjectLaunchers";

export interface ProjectCardProps extends ProjectSlotProps {
  onRemove: () => void;
}

export const ProjectCard: React.FC<ProjectCardProps> = ({ project, onRemove }) => {
  const { cppCompileByProfile, dismissCppCompile } = useWorkspace();
  const launchers = useProjectLaunchers(project);
  const { profile } = project;
  const compile = cppCompileByProfile[profile.id] ?? null;
  const compilingCpp = Boolean(compile && !compile.done);

  return (
    <HubCard
      title={project.displayName}
      titleHint={profile.uprojectPath}
      cover={<ProjectCover thumbnailUrl={project.thumbnailUrl} projectName={project.displayName} />}
      chips={
        <>
          {project.gitRoot && <ProjectBranchChip project={project} />}
          <ProjectVersionChip project={project} />
          <ProjectSteamChip project={project} />
          <ProjectDestinationChip project={project} />
        </>
      }
      tools={
        <>
          <ProjectTools project={project} launchers={launchers} compilingCpp={compilingCpp} />
          <ProjectMenu
            project={project}
            compilingCpp={compilingCpp}
            onCompileCpp={() => void launchers.compileCpp()}
            onRemove={onRemove}
          />
        </>
      }
      isRunning={project.isRunning}
      live={<ProjectLivePanel project={project} />}
      idle={
        <>
          {project.engine ? (
            <ProjectRunBar project={project} />
          ) : (
            <ProjectEngineLink project={project} />
          )}
          <ProjectStatusLine project={project} />
        </>
      }
    >
      {compile && (
        <CppCompileStrip compile={compile} onDismiss={() => dismissCppCompile(profile.id)} />
      )}
    </HubCard>
  );
};
