import React from "react";
import { ForgeChoiceButton } from "../ForgeChoiceButton";
import type { HubProject } from "../hub/hubProject";

/** Projects a schedule builds, kept in the order of the Hub. */
export const ScheduleProjectsField: React.FC<{
  projects: readonly HubProject[];
  selectedIds: readonly string[];
  onChange: (ids: string[]) => void;
}> = ({ projects, selectedIds, onChange }) => {
  const toggle = (id: string) =>
    onChange(
      projects
        .map((project) => project.profile.id)
        .filter((item) => (item === id ? !selectedIds.includes(id) : selectedIds.includes(item)))
    );

  return (
    <div className="flex flex-wrap gap-[6px]">
      {projects.map(({ profile, displayName }) => (
        <ForgeChoiceButton
          key={profile.id}
          role="checkbox"
          variant="outlined"
          active={selectedIds.includes(profile.id)}
          onClick={() => toggle(profile.id)}
          className="h-[34px] max-w-full px-[13px] rounded-[10px] text-[12px] font-medium"
        >
          <span className="truncate">{displayName}</span>
        </ForgeChoiceButton>
      ))}
    </div>
  );
};
