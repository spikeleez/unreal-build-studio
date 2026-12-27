import React from "react";
import { CircleAlert, X } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { ForgeIconButton } from "../ForgeIconButton";
import type { ProjectSlotProps } from "../hub/hubProject";
import { BuildVerbButton } from "./BuildVerbButton";
import { QueueNotice } from "./QueueNotice";
import { SequenceButtons } from "./SequenceButtons";
import { SteamOnlyButton } from "./SteamOnlyButton";

/** What a project can do in one click. */
export const ProjectRunBar: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  const { startProblem, dismissStartProblem } = useWorkspace();
  const { profile } = project;
  const problem = startProblem?.profileId === profile.id ? startProblem.message : null;

  return (
    <div className="min-w-0 flex flex-col gap-[8px]">
      <div className="flex flex-wrap items-center gap-[8px] min-w-0">
        <BuildVerbButton profile={profile} action="build" />
        <BuildVerbButton profile={profile} action="build_and_steam" />
        <SteamOnlyButton profile={profile} />
        <SequenceButtons profile={profile} />
      </div>
      <QueueNotice profileId={profile.id} />
      {problem && (
        <div role="alert" className="min-w-0 flex items-start gap-[7px] text-[var(--red)]">
          <CircleAlert className="w-[14px] h-[14px] mt-[6px] shrink-0" />
          <span className="min-w-0 pt-[5px] text-[12px] leading-[16px] break-words [overflow-wrap:anywhere] whitespace-pre-line">
            {problem}
          </span>
          <ForgeIconButton size="sm" label={t("Fechar", "Dismiss")} onClick={dismissStartProblem}>
            <X className="w-[13px] h-[13px]" />
          </ForgeIconButton>
        </div>
      )}
    </div>
  );
};
