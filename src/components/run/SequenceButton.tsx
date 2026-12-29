import React, { useRef, useState } from "react";
import { Layers, Plus } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildProfile, BuildSequence } from "../../types/models";
import { createSequence, getRunConfig, withSequence } from "../../utils/buildSteps";
import { ForgeButton } from "../ForgeUI";
import { RunSplitButton } from "./RunSplitButton";
import { SequencePopover } from "./SequencePopover";
import { sequenceLabel, sequenceSummary } from "./stepPresentation";
import { useFeaturedSequence } from "./useFeaturedSequence";
import { useSteamGate } from "./useSteamGate";

/** Runs several builds in one click. The arrow lists the other sequences of the project. */
export const SequenceButton: React.FC<{ profile: BuildProfile }> = ({ profile }) => {
  const { t } = useI18n();
  const { history, changeProfile, openSurface, runSequence } = useWorkspace();
  const canRun = useSteamGate(profile);
  const { sequences } = getRunConfig(profile);
  const { featured, feature } = useFeaturedSequence(profile.id, sequences);
  const [open, setOpen] = useState(false);
  const optionsRef = useRef<HTMLButtonElement>(null);

  const edit = (sequence: BuildSequence) =>
    openSurface("sequence", { profileId: profile.id, params: { sequenceId: sequence.id } });

  const create = () => {
    const sequence = createSequence(profile, history);
    changeProfile(withSequence(profile, sequence));
    feature(sequence.id);
    edit(sequence);
  };

  const run = (sequence: BuildSequence) => {
    feature(sequence.id);
    if (sequence.steps.length === 0) edit(sequence);
    else if (canRun(sequence.steps)) void runSequence(profile, sequence);
  };

  if (!featured) {
    return (
      <ForgeButton
        variant="ghost"
        title={t("Várias builds em um clique", "Several builds in one click")}
        onClick={create}
      >
        <Plus className="w-[14px] h-[14px]" />
        {t("Várias builds", "Several builds")}
      </ForgeButton>
    );
  }

  return (
    <>
      <RunSplitButton
        icon={<Layers className="w-[14px] h-[14px]" />}
        label={sequenceLabel(featured, t)}
        detail={t(`${featured.steps.length} builds`, `${featured.steps.length} builds`)}
        title={sequenceSummary(profile, featured)}
        onRun={() => run(featured)}
        optionsLabel={t("Listas de builds", "Lists of builds")}
        optionsOpen={open}
        optionsRef={optionsRef}
        onOptions={() => setOpen((prev) => !prev)}
      />
      <SequencePopover
        open={open}
        anchorRef={optionsRef}
        onClose={() => setOpen(false)}
        profile={profile}
        sequences={sequences}
        onRun={run}
        onEdit={edit}
        onCreate={create}
      />
    </>
  );
};
