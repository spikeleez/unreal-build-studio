import React, { useState } from "react";
import { Play, Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useI18n } from "../../i18n";
import type { BuildAction, BuildSequence, BuildStep } from "../../types/models";
import {
  automaticSequenceName,
  createNextStep,
  findSharedBuild,
  getRunConfig,
  resolveStep,
  suggestSteamBranch,
  withoutSequence,
  withSequence,
  withSteps,
  withSupportedPlatform,
} from "../../utils/buildSteps";
import { ForgeButton, ForgeConfirmDialog, ForgeFieldLabel, ForgeTextField } from "../ForgeUI";
import { SurfaceBody } from "../surface/ForgeSurface";
import { SequenceStepCard } from "./SequenceStepCard";
import { useSteamGate } from "./useSteamGate";

const SequenceEditor: React.FC<{ sequence: BuildSequence }> = ({ sequence }) => {
  const { t } = useI18n();
  const {
    profile,
    history,
    buildSchedules,
    changeProfile,
    openSurface,
    closeSurface,
    runSequence,
  } = useWorkspace();
  const canRun = useSteamGate(profile, "sequence");
  const [openStepId, setOpenStepId] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const { steps } = sequence;

  const save = (next: BuildSequence) => changeProfile(withSequence(profile, next));
  const saveSteps = (next: BuildStep[]) => save(withSteps(sequence, next));

  const changeStep = (id: string, change: Partial<BuildStep>) =>
    saveSteps(
      steps.map((step) => (step.id === id ? withSupportedPlatform({ ...step, ...change }) : step))
    );

  const changeAction = (step: BuildStep, action: BuildAction) => {
    const { configuration, platform } = resolveStep(profile, step);
    const startsUploading = step.action === "build" && action !== "build";
    changeStep(step.id, {
      action,
      configuration,
      platform,
      ...(startsUploading && {
        steamBranch: suggestSteamBranch(profile, history, configuration),
      }),
    });
  };

  const moveStep = (index: number, offset: -1 | 1) => {
    const next = [...steps];
    const [moved] = next.splice(index, 1);
    next.splice(index + offset, 0, moved);
    saveSteps(next);
  };

  const addStep = () => {
    const step = createNextStep(profile, steps);
    saveSteps([...steps, step]);
    setOpenStepId(step.id);
  };

  const run = () => {
    if (!canRun(steps)) return;
    closeSurface();
    void runSequence(profile, sequence);
  };

  const remove = () => {
    setConfirmingDelete(false);
    changeProfile(withoutSequence(profile, sequence.id));
    closeSurface();
  };

  const scheduleNames = buildSchedules.schedules
    .filter((schedule) => schedule.sequenceId === sequence.id)
    .map((schedule) => schedule.name);

  return (
    <SurfaceBody>
      <ForgeFieldLabel label={t("Nome do botão", "Button name")}>
        <ForgeTextField
          aria-label={t("Nome do botão", "Button name")}
          value={sequence.name}
          placeholder={automaticSequenceName(steps)}
          onChange={(e) => save({ ...sequence, name: e.target.value })}
          onBlur={() => {
            if (!sequence.name.trim()) save({ ...sequence, name: automaticSequenceName(steps) });
          }}
        />
      </ForgeFieldLabel>

      <div className="flex flex-col gap-[8px]">
        <ol className="m-0 p-0 flex flex-col gap-[8px]">
          {steps.map((step, index) => (
            <SequenceStepCard
              key={step.id}
              profile={profile}
              step={step}
              position={index + 1}
              total={steps.length}
              sharedWith={findSharedBuild(profile, steps, index)}
              open={openStepId === step.id}
              onToggle={() => setOpenStepId((prev) => (prev === step.id ? null : step.id))}
              onChangeAction={(action) => changeAction(step, action)}
              onChange={(change) => changeStep(step.id, change)}
              onMove={(offset) => moveStep(index, offset)}
              onRemove={() => saveSteps(steps.filter((other) => other.id !== step.id))}
              onOpenSteam={() =>
                openSurface("steam", { profileId: profile.id, returnTo: "sequence" })
              }
            />
          ))}
        </ol>
        <ForgeButton variant="ghost" className="self-start" onClick={addStep}>
          <Plus className="w-[14px] h-[14px]" />
          {t("Adicionar build", "Add build")}
        </ForgeButton>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-[10px]">
        <ForgeButton variant="ghost" onClick={() => setConfirmingDelete(true)}>
          <Trash2 className="w-[14px] h-[14px]" />
          {t("Excluir", "Delete")}
        </ForgeButton>
        <ForgeButton variant="primary" disabled={steps.length === 0} onClick={run}>
          <Play className="w-[14px] h-[14px]" />
          {t(`Rodar ${steps.length} builds`, `Run ${steps.length} builds`)}
        </ForgeButton>
      </div>

      <ForgeConfirmDialog
        open={confirmingDelete}
        title={t(`Excluir ${sequence.name}?`, `Delete ${sequence.name}?`)}
        message={
          scheduleNames.length > 0
            ? t(
                `O botão sai do projeto e ${scheduleNames.join(", ")} para de rodar.`,
                `The button leaves the project and ${scheduleNames.join(", ")} stops running.`
              )
            : t(
                "O botão sai do projeto. As builds já feitas continuam.",
                "The button leaves the project. Builds already made stay."
              )
        }
        confirmLabel={t("Excluir", "Delete")}
        cancelLabel={t("Manter", "Keep")}
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={remove}
      />
    </SurfaceBody>
  );
};

/** Edits a button that runs several builds, one after the other. */
export const SequenceSurface: React.FC<SurfaceProps<"sequence">> = ({ params }) => {
  const { profile } = useWorkspace();
  const { sequences } = getRunConfig(profile);
  const sequence = sequences.find((candidate) => candidate.id === params.sequenceId) ?? sequences[0];
  return sequence ? <SequenceEditor key={sequence.id} sequence={sequence} /> : <SurfaceBody>{null}</SurfaceBody>;
};
