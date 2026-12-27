import React from "react";
import { useI18n } from "../../i18n";
import type { BuildSchedule } from "../../types/automation";
import type { BuildSequence, PipelineActionMode } from "../../types/models";
import { pipelineModeLabel } from "../../utils/automationLabels";
import { ForgeChoiceButton } from "../ForgeChoiceButton";

const MAIN_MODES: readonly PipelineActionMode[] = ["unreal_only", "full_pipeline", "steam_only"];
const OTHER_MODES: readonly PipelineActionMode[] = ["compile_cpp", "git_only", "zip_only"];

/** What a schedule runs: one of the actions of the card, a saved sequence or a smaller task. */
export const ScheduleActionField: React.FC<{
  schedule: BuildSchedule;
  /** Sequences of the only project of the schedule. */
  sequences: readonly BuildSequence[];
  onChange: (next: Pick<BuildSchedule, "mode" | "sequenceId">) => void;
}> = ({ schedule, sequences, onChange }) => {
  const { t } = useI18n();

  const renderOption = (
    id: string,
    label: string,
    active: boolean,
    next: Pick<BuildSchedule, "mode" | "sequenceId">
  ) => (
    <ForgeChoiceButton
      key={id}
      role="radio"
      variant="outlined"
      indicatorId="schedule-action"
      active={active}
      onClick={() => onChange(next)}
      className="h-[34px] px-[13px] rounded-[10px] text-[12px] font-medium"
    >
      {label}
    </ForgeChoiceButton>
  );

  const renderMode = (mode: PipelineActionMode) =>
    renderOption(
      mode,
      pipelineModeLabel(mode, t),
      !schedule.sequenceId && schedule.mode === mode,
      { mode, sequenceId: null }
    );

  return (
    <div role="radiogroup" aria-label={t("O que rodar", "What to run")} className="flex flex-wrap gap-[6px]">
      {MAIN_MODES.map(renderMode)}
      {sequences.map((sequence) =>
        renderOption(sequence.id, sequence.name, schedule.sequenceId === sequence.id, {
          mode: "full_pipeline",
          sequenceId: sequence.id,
        })
      )}
      {OTHER_MODES.map(renderMode)}
    </div>
  );
};
