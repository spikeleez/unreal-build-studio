import React from "react";
import { Play } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildSchedule } from "../../types/automation";
import {
  formatNextScheduleRun,
  scheduleActionLabel,
  scheduleTriggerSummary,
} from "../../utils/automationLabels";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeSwitch } from "../ForgeUI";

/** One schedule in a list. The text opens it, the switch turns it on and off. */
export const ScheduleRow: React.FC<{
  schedule: BuildSchedule;
  onOpen: () => void;
}> = ({ schedule, onOpen }) => {
  const { t } = useI18n();
  const { buildSchedules, hubProjects, profiles, showToast } = useWorkspace();

  const projects = schedule.profileIds
    .map((id) => hubProjects.find((project) => project.profile.id === id)?.displayName)
    .filter(Boolean)
    .join(", ");
  const { lastError, lastStatusNote } = schedule.state;
  const summary = scheduleTriggerSummary(schedule.trigger, t, schedule.overrides?.branch);
  const details = [
    projects || t("Projeto removido", "Removed project"),
    scheduleActionLabel(schedule, profiles, t),
    schedule.name !== summary && summary,
  ].filter(Boolean);

  const attempt = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (e) {
      showToast(String(e));
    }
  };

  return (
    <div className="flex items-center gap-[8px] pr-[14px]">
      <button
        type="button"
        onClick={onOpen}
        className="min-w-0 flex-1 pl-[14px] py-[10px] flex flex-col gap-[2px] text-left rounded-[12px] cursor-pointer group"
      >
        <span className="w-full flex items-baseline gap-[8px] min-w-0">
          <span className="min-w-0 truncate text-[13px] leading-[17px] font-medium text-[var(--label-primary)] group-hover:underline underline-offset-[3px]">
            {schedule.name}
          </span>
          <span
            className={`shrink-0 text-[11.5px] leading-[15px] ${
              schedule.enabled ? "text-[var(--profile-ink)]" : "text-[var(--label-secondary)]"
            }`}
          >
            {formatNextScheduleRun(schedule, t)}
          </span>
        </span>
        <span className="w-full text-[11.5px] leading-[15px] text-[var(--label-secondary)] [overflow-wrap:anywhere]">
          {details.join(" · ")}
        </span>
        {(lastError || lastStatusNote) && (
          <span
            className={`w-full text-[11.5px] leading-[15px] [overflow-wrap:anywhere] ${
              lastError ? "text-[var(--red)]" : "text-[var(--label-secondary)]"
            }`}
          >
            {lastError || lastStatusNote}
          </span>
        )}
      </button>
      <ForgeIconButton
        size="sm"
        label={t("Rodar agora", "Run now")}
        onClick={() => void attempt(() => buildSchedules.runNow(schedule.id))}
      >
        <Play className="w-[14px] h-[14px]" />
      </ForgeIconButton>
      <ForgeSwitch
        showStateText={false}
        ariaLabel={t(`Ligar ${schedule.name}`, `Turn on ${schedule.name}`)}
        checked={schedule.enabled}
        onChange={(enabled) =>
          void attempt(() => buildSchedules.setEnabled(schedule.id, enabled))
        }
      />
    </div>
  );
};
