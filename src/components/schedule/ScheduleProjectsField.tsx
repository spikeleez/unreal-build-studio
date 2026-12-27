import React from "react";
import type { BuildProfile } from "../../types/models";
import { ForgeChoiceButton } from "../ForgeChoiceButton";

/** Projects a schedule builds, kept in the order of the Hub. */
export const ScheduleProjectsField: React.FC<{
  profiles: readonly BuildProfile[];
  selectedIds: readonly string[];
  onChange: (ids: string[]) => void;
}> = ({ profiles, selectedIds, onChange }) => {
  const toggle = (id: string) =>
    onChange(
      profiles
        .map((profile) => profile.id)
        .filter((item) => (item === id ? !selectedIds.includes(id) : selectedIds.includes(item)))
    );

  return (
    <div className="flex flex-wrap gap-[6px]">
      {profiles.map((profile) => (
        <ForgeChoiceButton
          key={profile.id}
          role="checkbox"
          variant="outlined"
          active={selectedIds.includes(profile.id)}
          onClick={() => toggle(profile.id)}
          className="h-[34px] max-w-full px-[13px] rounded-[10px] text-[12px] font-medium"
        >
          <span className="truncate">{profile.name}</span>
        </ForgeChoiceButton>
      ))}
    </div>
  );
};
