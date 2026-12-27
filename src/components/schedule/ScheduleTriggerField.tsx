import React from "react";
import { useI18n } from "../../i18n";
import type { ScheduleTrigger, ScheduleTriggerKind } from "../../types/automation";
import { WEEKDAYS } from "../../utils/automationLabels";
import { ForgeChoiceButton } from "../ForgeChoiceButton";
import { ForgeSegmentedControl, type ForgeSegmentedOption } from "../ForgeSegmentedControl";
import { ForgeFieldLabel, ForgeTextField } from "../ForgeUI";
import { DEFAULT_TRIGGERS } from "./scheduleDraft";

const INTERVAL_PRESETS = [30, 60, 120, 360, 720] as const;
const POLL_PRESETS = [1, 5, 15, 30] as const;
const MIN_INTERVAL_MINUTES = 5;
const MIN_POLL_MINUTES = 1;

const CHIP_CLASS = "h-[34px] min-w-[44px] px-[11px] rounded-[10px] text-[12px] font-medium";

function formatMinutes(minutes: number): string {
  return minutes % 60 === 0 ? `${minutes / 60}h` : `${minutes} min`;
}

const MinutesField: React.FC<{
  label: string;
  layoutId: string;
  presets: readonly number[];
  min: number;
  value: number;
  onChange: (minutes: number) => void;
}> = ({ label, layoutId, presets, min, value, onChange }) => {
  const { t } = useI18n();
  const otherLabel = t("Outro intervalo em minutos", "Another interval in minutes");
  return (
    <ForgeFieldLabel label={label}>
      <div className="flex flex-wrap items-center gap-[6px]">
        {presets.map((minutes) => (
          <ForgeChoiceButton
            key={minutes}
            role="radio"
            variant="outlined"
            indicatorId={layoutId}
            active={minutes === value}
            onClick={() => onChange(minutes)}
            className={CHIP_CLASS}
          >
            {formatMinutes(minutes)}
          </ForgeChoiceButton>
        ))}
        <div className="w-[116px]" title={otherLabel}>
          <ForgeTextField
            type="number"
            min={min}
            aria-label={otherLabel}
            value={value || ""}
            onChange={(e) => onChange(Math.max(0, Number.parseInt(e.target.value, 10) || 0))}
            onBlur={() => onChange(Math.max(min, value))}
          />
        </div>
        <span className="text-[12px] leading-[16px] text-[var(--label-secondary)]">min</span>
      </div>
    </ForgeFieldLabel>
  );
};

/** When a schedule fires. */
export const ScheduleTriggerField: React.FC<{
  trigger: ScheduleTrigger;
  onChange: (next: ScheduleTrigger) => void;
}> = ({ trigger, onChange }) => {
  const { t } = useI18n();
  const kinds: readonly ForgeSegmentedOption<ScheduleTriggerKind>[] = [
    { id: "daily", label: t("Em um horário", "At a set time") },
    { id: "interval", label: t("De tempos em tempos", "Every so often") },
    { id: "git_commit", label: t("A cada commit", "On every commit") },
  ];
  const timeLabel = t("Horário", "Time");

  const toggleWeekday = (weekdays: readonly number[], day: number) =>
    weekdays.includes(day)
      ? weekdays.filter((item) => item !== day)
      : [...weekdays, day].sort((a, b) => a - b);

  return (
    <div className="flex flex-col gap-[14px]">
      <ForgeSegmentedControl
        layoutId="schedule-trigger"
        label={t("Quando rodar", "When to run")}
        options={kinds}
        value={trigger.kind}
        onChange={(kind) => {
          if (kind !== trigger.kind) onChange(DEFAULT_TRIGGERS[kind]);
        }}
      />
      {trigger.kind === "daily" && (
        <div className="flex flex-wrap gap-x-[20px] gap-y-[14px]">
          <div className="w-[120px]">
            <ForgeFieldLabel label={timeLabel}>
              <ForgeTextField
                type="time"
                aria-label={timeLabel}
                value={trigger.time}
                onChange={(e) => onChange({ ...trigger, time: e.target.value })}
              />
            </ForgeFieldLabel>
          </div>
          <ForgeFieldLabel
            label={
              trigger.weekdays.length === 0
                ? t("Dias (todos)", "Days (every day)")
                : t("Dias", "Days")
            }
          >
            <div className="flex flex-wrap gap-[6px]">
              {WEEKDAYS.map((day) => (
                <ForgeChoiceButton
                  key={day.value}
                  role="checkbox"
                  variant="outlined"
                  active={trigger.weekdays.includes(day.value)}
                  onClick={() =>
                    onChange({ ...trigger, weekdays: toggleWeekday(trigger.weekdays, day.value) })
                  }
                  className={CHIP_CLASS}
                >
                  {t(day.pt, day.en)}
                </ForgeChoiceButton>
              ))}
            </div>
          </ForgeFieldLabel>
        </div>
      )}
      {trigger.kind === "interval" && (
        <MinutesField
          label={t("A cada", "Every")}
          layoutId="schedule-interval"
          presets={INTERVAL_PRESETS}
          min={MIN_INTERVAL_MINUTES}
          value={trigger.everyMinutes}
          onChange={(everyMinutes) => onChange({ ...trigger, everyMinutes })}
        />
      )}
      {trigger.kind === "git_commit" && (
        <MinutesField
          label={t("Procurar commits novos a cada", "Look for new commits every")}
          layoutId="schedule-poll"
          presets={POLL_PRESETS}
          min={MIN_POLL_MINUTES}
          value={trigger.pollMinutes}
          onChange={(pollMinutes) => onChange({ ...trigger, pollMinutes })}
        />
      )}
    </div>
  );
};
