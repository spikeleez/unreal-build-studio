import React from "react";
import type { Translate } from "../../app/types";
import type { BuildAction, BuildProfile, BuildSequence } from "../../types/models";
import {
  describeStep,
  platformLabel,
  resolveStep,
  type ResolvedBuildStep,
} from "../../utils/buildSteps";
import { BrandIconSteamMono, PlatformBrandIcon } from "../BrandIcons";

export const BUILD_ACTIONS: readonly BuildAction[] = ["build", "build_and_steam", "steam_only"];

export function actionLabel(action: BuildAction, t: Translate): string {
  switch (action) {
    case "build":
      return "Build";
    case "build_and_steam":
      return "Build + Steam";
    case "steam_only":
      return t("Só Steam", "Steam only");
  }
}

export const StepIcon: React.FC<{
  step: Pick<ResolvedBuildStep, "action" | "platform">;
  className?: string;
}> = ({ step, className = "w-[14px] h-[14px]" }) =>
  step.action === "build" ? (
    <PlatformBrandIcon platform={step.platform} className={className} />
  ) : (
    <BrandIconSteamMono className={className} />
  );

/** `Windows · Shipping → default`: the whole step in one line. */
export function stepSummary(step: ResolvedBuildStep): string {
  return `${platformLabel(step.platform)} · ${describeStep(step)}`;
}

export function sequenceLabel(sequence: BuildSequence, t: Translate): string {
  return sequence.name.trim() || t("Várias builds", "Several builds");
}

/** The steps of a sequence, one numbered line each. */
export function sequenceSummary(profile: BuildProfile, sequence: BuildSequence): string {
  return sequence.steps
    .map((step, index) => `${index + 1}. ${stepSummary(resolveStep(profile, step))}`)
    .join("\n");
}
