import React from "react";
import type { ProjectSlotProps } from "../hub/hubProject";
import { QueueNotice } from "./QueueNotice";
import { RunActionButton } from "./RunActionButton";
import { StartProblemNotice } from "./StartProblemNotice";

/** What a project can do in one click. */
export const ProjectRunBar: React.FC<ProjectSlotProps> = ({ project }) => {
  const { profile } = project;
  return (
    <div className="min-w-0 flex flex-col gap-[8px]">
      <RunActionButton profile={profile} />
      <QueueNotice profileId={profile.id} />
      <StartProblemNotice ownerId={profile.id} />
    </div>
  );
};
