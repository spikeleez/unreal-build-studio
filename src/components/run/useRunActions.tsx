import React from "react";
import { Layers } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildAction, BuildProfile, BuildSequence, PackagedBuild } from "../../types/models";
import {
  describeStep,
  findNewestPackage,
  getRunConfig,
  resolveStep,
  resolveVerb,
  type ResolvedBuildStep,
} from "../../utils/buildSteps";
import { countOf } from "../../utils/plural";
import { packageTitle } from "./PackagePicker";
import {
  actionLabel,
  BUILD_ACTIONS,
  sequenceLabel,
  sequenceSummary,
  StepIcon,
  stepSummary,
} from "./stepPresentation";
import { usePackagedBuilds } from "./usePackagedBuilds";
import { useSteamGate } from "./useSteamGate";

/** Something the run button can do, whatever is behind it. */
export interface RunAction {
  id: string;
  kind: "verb" | "sequence";
  icon: React.ReactNode;
  label: string;
  /** What a click uses, readable without hovering. */
  detail?: string;
  /** Longer detail for the menu, when there is one. */
  menuDetail?: string;
  title: string;
  run: () => void;
  configure: () => void;
}

export interface RunActionHandlers {
  onOpenOptions: (action: BuildAction) => void;
}

export function describePackage(build: PackagedBuild, step: ResolvedBuildStep): string {
  return `${packageTitle(build)} → ${step.steamBranch || "Steam"}`;
}

/** Everything a project can run in one click: the three verbs, then its sequences. */
export function useRunActions(
  profile: BuildProfile,
  { onOpenOptions }: RunActionHandlers
): RunAction[] {
  const { t } = useI18n();
  const { openSurface, runSequence, runVerb } = useWorkspace();
  const canRun = useSteamGate(profile);
  const hasSteam = profile.steamConfig.appId.trim() !== "";
  const packages = usePackagedBuilds(profile.id, hasSteam);

  const toBuildAction = (action: "build" | "build_and_steam"): RunAction => {
    const step = resolveVerb(profile, action);
    const uploads = action === "build_and_steam";
    return {
      id: action,
      kind: "verb",
      icon: <StepIcon step={step} />,
      label: actionLabel(action, t),
      detail: uploads && !hasSteam ? undefined : describeStep(step),
      title: uploads
        ? t(`Gerar e enviar: ${stepSummary(step)}`, `Build and upload: ${stepSummary(step)}`)
        : t(`Gerar: ${stepSummary(step)}`, `Build: ${stepSummary(step)}`),
      run: () => {
        if (canRun([step])) void runVerb(profile, action);
      },
      configure: () => onOpenOptions(action),
    };
  };

  const toUploadAction = (): RunAction => {
    const step = resolveVerb(profile, "steam_only");
    const newest = findNewestPackage(packages ?? [], step);
    return {
      id: "steam_only",
      kind: "verb",
      icon: <StepIcon step={step} />,
      label: actionLabel("steam_only", t),
      detail: hasSteam && newest ? describePackage(newest, step) : undefined,
      title: newest
        ? t(
            `Enviar ${newest.configuration} ${describePackage(newest, step)}, sem gerar outra build`,
            `Upload ${newest.configuration} ${describePackage(newest, step)} without building again`
          )
        : t("Enviar uma build que já está pronta", "Upload a build that is already made"),
      run: () => {
        if (!canRun([step])) return;
        if (newest) void runVerb(profile, "steam_only", { source: newest.source });
        else onOpenOptions("steam_only");
      },
      configure: () => onOpenOptions("steam_only"),
    };
  };

  const toSequenceAction = (sequence: BuildSequence): RunAction => {
    const { steps } = sequence;
    const edit = () =>
      openSurface("sequence", { profileId: profile.id, params: { sequenceId: sequence.id } });
    return {
      id: sequence.id,
      kind: "sequence",
      icon: <Layers className="w-[14px] h-[14px]" />,
      label: sequenceLabel(sequence, t),
      detail: countOf(steps.length, "build", "builds"),
      menuDetail: steps.map((step) => describeStep(resolveStep(profile, step))).join(" · "),
      title: sequenceSummary(profile, sequence),
      run: () => {
        if (steps.length === 0) edit();
        else if (canRun(steps)) void runSequence(profile, sequence);
      },
      configure: edit,
    };
  };

  return [
    ...BUILD_ACTIONS.map((action) =>
      action === "steam_only" ? toUploadAction() : toBuildAction(action)
    ),
    ...getRunConfig(profile).sequences.map(toSequenceAction),
  ];
}
