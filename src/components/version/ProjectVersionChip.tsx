import React from "react";
import { Tag } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { computeSmartVersionSummary } from "../../utils/smartVersioning";
import { ForgeChip } from "../ForgeChip";
import type { ProjectSlotProps } from "../hub/hubProject";

export const ProjectVersionChip: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  const { history, openSurface } = useWorkspace();
  const summary = computeSmartVersionSummary(project.profile, history);
  const next = `v${summary.nextVersion} #${summary.nextBuildNumber}`;

  return (
    <ForgeChip
      icon={<Tag className="w-[13px] h-[13px]" />}
      label={t(`Próxima versão: ${next}`, `Next version: ${next}`)}
      onClick={() => openSurface("version", { profileId: project.profile.id })}
    >
      <span className="tabular-nums">{next}</span>
    </ForgeChip>
  );
};
