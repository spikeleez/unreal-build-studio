import React from "react";
import { Layers, Pencil, Plus } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildProfile, BuildSequence } from "../../types/models";
import { createSequence, getRunConfig, resolveStep, withSequence } from "../../utils/buildSteps";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeButton } from "../ForgeUI";
import { RunSplitButton } from "./RunSplitButton";
import { stepSummary } from "./stepPresentation";
import { useSteamGate } from "./useSteamGate";

/** Buttons that run several builds each, and the door to create one. */
export const SequenceButtons: React.FC<{ profile: BuildProfile }> = ({ profile }) => {
  const { t } = useI18n();
  const { history, changeProfile, openSurface, runSequence } = useWorkspace();
  const canRun = useSteamGate(profile);
  const { sequences } = getRunConfig(profile);

  const edit = (sequenceId: string) =>
    openSurface("sequence", { profileId: profile.id, params: { sequenceId } });

  const create = () => {
    const sequence = createSequence(profile, history);
    changeProfile(withSequence(profile, sequence));
    edit(sequence.id);
  };

  const run = (sequence: BuildSequence) => {
    if (sequence.steps.length === 0) edit(sequence.id);
    else if (canRun(sequence.steps)) void runSequence(profile, sequence);
  };

  const createLabel = t("Várias builds em um clique", "Several builds in one click");

  return (
    <>
      {sequences.map((sequence) => (
        <RunSplitButton
          key={sequence.id}
          icon={<Layers className="w-[14px] h-[14px]" />}
          label={sequence.name.trim() || t("Várias builds", "Several builds")}
          detail={t(`${sequence.steps.length} builds`, `${sequence.steps.length} builds`)}
          title={sequence.steps
            .map((step, index) => `${index + 1}. ${stepSummary(resolveStep(profile, step))}`)
            .join("\n")}
          onRun={() => run(sequence)}
          optionsIcon={<Pencil className="w-[13px] h-[13px]" />}
          optionsLabel={t(`Editar ${sequence.name}`, `Edit ${sequence.name}`)}
          onOptions={() => edit(sequence.id)}
        />
      ))}
      {sequences.length > 0 ? (
        <ForgeIconButton label={createLabel} onClick={create}>
          <Plus className="w-[16px] h-[16px]" />
        </ForgeIconButton>
      ) : (
        <ForgeButton variant="ghost" title={createLabel} onClick={create}>
          <Plus className="w-[14px] h-[14px]" />
          {t("Várias builds", "Several builds")}
        </ForgeButton>
      )}
    </>
  );
};
