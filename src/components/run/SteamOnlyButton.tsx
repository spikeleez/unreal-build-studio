import React, { useRef, useState } from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildProfile, PackagedBuild } from "../../types/models";
import { toBuildConfiguration } from "../../utils/buildConfigurations";
import {
  findNewestPackage,
  findOwnSteamBranch,
  resolveVerb,
  suggestSteamBranch,
  withVerbChoice,
  type BuildStepChange,
} from "../../utils/buildSteps";
import { ForgeFieldLabel } from "../ForgeUI";
import { PackagePicker, packageTitle } from "./PackagePicker";
import { RunSplitButton } from "./RunSplitButton";
import { SteamTargetFields } from "./SteamTargetFields";
import { actionLabel, StepIcon } from "./stepPresentation";
import { usePackagedBuilds } from "./usePackagedBuilds";
import { useSteamGate } from "./useSteamGate";
import { VerbPopover } from "./VerbPopover";

/** Sends a build that is already made. Nothing is compiled. */
export const SteamOnlyButton: React.FC<{ profile: BuildProfile }> = ({ profile }) => {
  const { t } = useI18n();
  const { history, changeProfile, openSurface, runVerb } = useWorkspace();
  const canRun = useSteamGate(profile);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<PackagedBuild | null>(null);
  const optionsRef = useRef<HTMLButtonElement>(null);

  const hasSteam = profile.steamConfig.appId.trim() !== "";
  const packages = usePackagedBuilds(profile.id, hasSteam);
  const step = resolveVerb(profile, "steam_only");
  const newest = findNewestPackage(packages ?? [], step);
  const selected = picked ?? newest;
  const ownBranch = findOwnSteamBranch(profile, step);
  const label = actionLabel("steam_only", t);
  const icon = <StepIcon step={step} />;
  const describe = (build: PackagedBuild) =>
    `${packageTitle(build)} → ${step.steamBranch || "Steam"}`;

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

  const close = () => {
    setOpen(false);
    setPicked(null);
  };

  const send = (build: PackagedBuild | null) => {
    if (!canRun([step])) return;
    if (build) void runVerb(profile, "steam_only", { source: build.source });
    else setOpen(true);
  };

  return (
    <>
      <RunSplitButton
        icon={icon}
        label={label}
        detail={hasSteam && newest ? (ownBranch ? describe(newest) : packageTitle(newest)) : undefined}
        title={
          newest
            ? t(
                `Enviar ${newest.configuration} ${describe(newest)}, sem gerar outra build`,
                `Upload ${newest.configuration} ${describe(newest)} without building again`
              )
            : t("Enviar uma build que já está pronta", "Upload a build that is already made")
        }
        onRun={() => send(newest)}
        optionsLabel={t(`Opções de ${label}`, `${label} options`)}
        optionsOpen={open}
        optionsRef={optionsRef}
        onOptions={() => (open ? close() : setOpen(true))}
      />
      <VerbPopover
        open={open}
        anchorRef={optionsRef}
        onClose={close}
        runIcon={icon}
        runLabel={
          selected
            ? t(`Enviar ${describe(selected)}`, `Upload ${describe(selected)}`)
            : t("Escolha uma build", "Choose a build")
        }
        runDisabled={!selected}
        onRun={() => send(selected)}
      >
        <ForgeFieldLabel label={t("Build", "Build")}>
          <PackagePicker
            profile={profile}
            packages={packages ?? []}
            selected={selected}
            onSelect={pick}
          />
        </ForgeFieldLabel>
        <SteamTargetFields
          profile={profile}
          step={step}
          onChange={remember}
          onOpenSteam={() => {
            close();
            openSurface("steam", { profileId: profile.id });
          }}
        />
      </VerbPopover>
    </>
  );
};
