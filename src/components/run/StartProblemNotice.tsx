import React from "react";
import { CircleAlert, X } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { ForgeIconButton } from "../ForgeIconButton";

/** Why the last click on this card did not start a run. */
export const StartProblemNotice: React.FC<{ ownerId: string }> = ({ ownerId }) => {
  const { t } = useI18n();
  const { startProblem, dismissStartProblem } = useWorkspace();
  if (startProblem?.profileId !== ownerId) return null;

  return (
    <div role="alert" className="min-w-0 flex items-start gap-[7px] text-[var(--red)]">
      <CircleAlert className="w-[14px] h-[14px] mt-[6px] shrink-0" />
      <span className="min-w-0 pt-[5px] text-[12px] leading-[16px] break-words [overflow-wrap:anywhere] whitespace-pre-line">
        {startProblem.message}
      </span>
      <ForgeIconButton size="sm" label={t("Fechar", "Dismiss")} onClick={dismissStartProblem}>
        <X className="w-[13px] h-[13px]" />
      </ForgeIconButton>
    </div>
  );
};
