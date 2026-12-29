import React, { useState } from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { PackagedBuild } from "../../types/models";
import { toBuildConfiguration } from "../../utils/buildConfigurations";
import {
  findNewestPackage,
  resolveVerb,
  suggestSteamBranch,
  withVerbChoice,
  type BuildStepChange,
} from "../../utils/buildSteps";
import { ForgeFieldLabel } from "../ForgeUI";
import type { VerbOptionsProps } from "./BuildVerbOptions";
import { PackagePicker } from "./PackagePicker";
import { RunOptionsPanel } from "./RunOptionsPanel";
import { SteamTargetFields } from "./SteamTargetFields";
import { actionLabel, StepIcon } from "./stepPresentation";
import { usePackagedBuilds } from "./usePackagedBuilds";
import { describePackage } from "./useRunActions";
import { useSteamGate } from "./useSteamGate";

/** Which finished build goes to Steam, and where. Nothing is compiled. */
export const SteamOnlyOptions: React.FC<VerbOptionsProps> = ({
  profile,
  onBack,
  onClose,
  onUsed,
}) => {
  const { t } = useI18n();
  const { history, changeProfile, openSurface, runVerb } = useWorkspace();
  const canRun = useSteamGate(profile);
  const [picked, setPicked] = useState<PackagedBuild | null>(null);

  const packages = usePackagedBuilds(profile.id, profile.steamConfig.appId.trim() !== "") ?? [];
  const step = resolveVerb(profile, "steam_only");
  const selected = picked ?? findNewestPackage(packages, step);

  const remember = (change: BuildStepChange) =>
    changeProfile(withVerbChoice(profile, "steam_only", change));

  const pick = (build: PackagedBuild) => {
    setPicked(build);
    const configuration = toBuildConfiguration(build.configuration);
    const isKnownBuild = build.source.kind !== "path" && configuration !== null;
    if (isKnownBuild && configuration !== step.configuration) {
      remember({
        configuration,
        platform: build.platform || step.platform,
        steamBranch: suggestSteamBranch(profile, history, configuration),
      });
    }
  };

  const send = () => {
    if (!selected) return;
    onClose();
    onUsed();
    if (canRun([step])) void runVerb(profile, "steam_only", { source: selected.source });
  };

  return (
    <RunOptionsPanel
      title={actionLabel("steam_only", t)}
      onBack={onBack}
      runIcon={<StepIcon step={step} />}
      runLabel={
        selected
          ? t(
              `Enviar ${describePackage(selected, step)}`,
              `Upload ${describePackage(selected, step)}`
            )
          : t("Escolha uma build", "Choose a build")
      }
      runDisabled={!selected}
      onRun={send}
    >
      <ForgeFieldLabel label={t("Build", "Build")}>
        <PackagePicker profile={profile} packages={packages} selected={selected} onSelect={pick} />
      </ForgeFieldLabel>
      <SteamTargetFields
        profile={profile}
        step={step}
        onChange={remember}
        onOpenSteam={() => {
          onClose();
          openSurface("steam", { profileId: profile.id });
        }}
      />
    </RunOptionsPanel>
  );
};
