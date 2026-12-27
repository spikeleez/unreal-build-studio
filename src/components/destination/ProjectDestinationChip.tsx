import React from "react";
import { Folder } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { ForgeChip } from "../ForgeChip";
import type { ProjectSlotProps } from "../hub/hubProject";
import { describeDestination } from "./destinationModel";
import { BrandIconDrive } from "../BrandIcons";

export const ProjectDestinationChip: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  const { settings, openSurface } = useWorkspace();
  const destination = describeDestination(project.profile, settings, t);

  return (
    <ForgeChip
      icon={
        destination.kind === "google_drive" ? (
          <BrandIconDrive className="w-[13px] h-[13px]" />
        ) : (
          <Folder className="w-[13px] h-[13px]" />
        )
      }
      tone={destination.problem ? "warning" : "default"}
      label={destination.problem ?? t(`As builds vão para ${destination.path}`, `Builds go to ${destination.path}`)}
      onClick={() => openSurface("destination", { profileId: project.profile.id })}
    >
      {destination.label}
    </ForgeChip>
  );
};
