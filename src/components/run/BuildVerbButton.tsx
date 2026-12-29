import React, { useRef, useState } from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildProfile } from "../../types/models";
import {
  describeStep,
  findOwnSteamBranch,
  resolveVerb,
  withVerbChoice,
  type BuildStepChange,
} from "../../utils/buildSteps";
import { BuildTargetFields } from "./BuildTargetFields";
import { RunSplitButton } from "./RunSplitButton";
import { SteamTargetFields } from "./SteamTargetFields";
import { actionLabel, StepIcon, stepSummary } from "./stepPresentation";
import { useSteamGate } from "./useSteamGate";
import { VerbPopover } from "./VerbPopover";

export interface BuildVerbButtonProps {
  profile: BuildProfile;
  action: "build" | "build_and_steam";
}

/** Compiles the project, and sends it to Steam when the action says so. */
export const BuildVerbButton: React.FC<BuildVerbButtonProps> = ({ profile, action }) => {
  const { t } = useI18n();
  const { changeProfile, openSurface, runVerb } = useWorkspace();
  const canRun = useSteamGate(profile);
  const [open, setOpen] = useState(false);
  const optionsRef = useRef<HTMLButtonElement>(null);

  const uploads = action === "build_and_steam";
  const hasSteam = profile.steamConfig.appId.trim() !== "";
  const step = resolveVerb(profile, action);
  const ownBranch = findOwnSteamBranch(profile, step);
  const label = actionLabel(action, t);
  const icon = <StepIcon step={step} />;

  const remember = (change: BuildStepChange) => changeProfile(withVerbChoice(profile, action, change));
  const run = () => {
    if (canRun([step])) void runVerb(profile, action);
  };

  return (
    <>
      <RunSplitButton
        primary={!uploads}
        icon={icon}
        label={label}
        detail={uploads && !hasSteam ? undefined : ownBranch ? describeStep(step) : step.configuration}
        title={
          uploads
            ? t(`Gerar e enviar: ${stepSummary(step)}`, `Build and upload: ${stepSummary(step)}`)
            : t(`Gerar: ${stepSummary(step)}`, `Build: ${stepSummary(step)}`)
        }
        onRun={run}
        optionsLabel={t(`Opções de ${label}`, `${label} options`)}
        optionsOpen={open}
        optionsRef={optionsRef}
        onOptions={() => setOpen((prev) => !prev)}
      />
      <VerbPopover
        open={open}
        anchorRef={optionsRef}
        onClose={() => setOpen(false)}
        runIcon={icon}
        runLabel={
          uploads
            ? t(`Gerar e enviar ${describeStep(step)}`, `Build and upload ${describeStep(step)}`)
            : t(`Gerar ${describeStep(step)}`, `Build ${describeStep(step)}`)
        }
        onRun={run}
      >
        <BuildTargetFields step={step} onChange={remember} />
        {uploads && (
          <SteamTargetFields
            profile={profile}
            step={step}
            onChange={remember}
            onOpenSteam={() => {
              setOpen(false);
              openSurface("steam", { profileId: profile.id });
            }}
          />
        )}
      </VerbPopover>
    </>
  );
};
