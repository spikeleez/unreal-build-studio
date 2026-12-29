import React from "react";
import { useI18n } from "../../i18n";
import { SteamGuardInline } from "../steam/SteamGuardInline";
import type { ProjectSlotProps } from "./hubProject";
import { RunLivePanel } from "./RunLivePanel";

export const ProjectLivePanel: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  return (
    <RunLivePanel
      ownerId={project.profile.id}
      cancelNote={t(
        "O que já foi gerado continua no disco e a versão não avança.",
        "Files already generated stay on disk and the version does not advance."
      )}
    >
      <SteamGuardInline project={project} />
    </RunLivePanel>
  );
};
