import React from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildProfile } from "../../types/models";
import {
  describeStep,
  resolveVerb,
  withVerbChoice,
  type BuildStepChange,
} from "../../utils/buildSteps";
import { BuildTargetFields } from "./BuildTargetFields";
import { RunOptionsPanel } from "./RunOptionsPanel";
import { SteamTargetFields } from "./SteamTargetFields";
import { actionLabel, StepIcon } from "./stepPresentation";

export interface VerbOptionsProps {
  profile: BuildProfile;
  onBack: () => void;
  onClose: () => void;
  /** Called when the action starts from here. */
  onUsed: () => void;
}

/** What a build uses, and where it goes on Steam when the action uploads it. */
export const BuildVerbOptions: React.FC<
  VerbOptionsProps & { action: "build" | "build_and_steam"; onRun: () => void }
> = ({ profile, action, onBack, onClose, onUsed, onRun }) => {
  const { t } = useI18n();
  const { changeProfile, openSurface } = useWorkspace();
  const uploads = action === "build_and_steam";
  const step = resolveVerb(profile, action);

  const remember = (change: BuildStepChange) =>
    changeProfile(withVerbChoice(profile, action, change));

  return (
    <RunOptionsPanel
      title={actionLabel(action, t)}
      onBack={onBack}
      runIcon={<StepIcon step={step} />}
      runLabel={
        uploads
          ? t(`Gerar e enviar ${describeStep(step)}`, `Build and upload ${describeStep(step)}`)
          : t(`Gerar ${describeStep(step)}`, `Build ${describeStep(step)}`)
      }
      onRun={() => {
        onClose();
        onUsed();
        onRun();
      }}
    >
      <BuildTargetFields step={step} onChange={remember} />
      {uploads && (
        <SteamTargetFields
          profile={profile}
          step={step}
          onChange={remember}
          onOpenSteam={() => {
            onClose();
            openSurface("steam", { profileId: profile.id });
          }}
        />
      )}
    </RunOptionsPanel>
  );
};
