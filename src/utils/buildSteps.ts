import type {
  BuildAction,
  BuildConfiguration,
  BuildHistoryEntry,
  BuildProfile,
  BuildSequence,
  BuildStep,
  PackagedBuild,
  ProjectRunConfig,
} from "../types/models";
import { ALL_BUILD_CONFIGURATIONS, getSelectedConfigurations } from "./buildConfigurations";
import { isDefaultSteamBranch } from "./steamBranch";

/** A step with everything the project decides already filled in. */
export interface ResolvedBuildStep extends BuildStep {
  configuration: BuildConfiguration;
  steamBranch: string;
}

export type BuildStepChange = Partial<Omit<BuildStep, "id" | "action">>;

export const DEFAULT_STEAM_BRANCH = "default";

export const BUILD_PLATFORMS = ["Win64", "Linux", "Android"] as const;

const EMPTY_RUN_CONFIG: ProjectRunConfig = {
  build: null,
  buildAndSteam: null,
  steamOnly: null,
  sequences: [],
};

const VERB_KEYS = {
  build: "build",
  build_and_steam: "buildAndSteam",
  steam_only: "steamOnly",
} as const satisfies Record<BuildAction, keyof ProjectRunConfig>;

export function platformLabel(platform: string): string {
  return platform === "Win64" ? "Windows" : platform;
}

export function platformsFor(action: BuildAction): readonly string[] {
  return action === "build" ? BUILD_PLATFORMS : BUILD_PLATFORMS.filter((p) => p !== "Android");
}

export function getRunConfig(profile: BuildProfile): ProjectRunConfig {
  return profile.runConfig ?? EMPTY_RUN_CONFIG;
}

export function createStep(action: BuildAction, change: BuildStepChange = {}): BuildStep {
  return {
    id: "",
    action,
    platform: "",
    configuration: null,
    steamBranch: null,
    steamDepotIds: [],
    source: null,
    ...change,
  };
}

/** Mirrors `build_sequences::project_configuration`. */
function projectConfiguration(profile: BuildProfile, action: BuildAction): BuildConfiguration {
  const configurations = getSelectedConfigurations(profile.unrealConfig);
  return action !== "build" && configurations.includes("Shipping") ? "Shipping" : configurations[0];
}

/** Mirrors `build_sequences::ResolvedStep::new`. */
export function resolveStep(profile: BuildProfile, step: BuildStep): ResolvedBuildStep {
  return {
    ...step,
    platform: step.platform.trim() || profile.unrealConfig.platform,
    configuration: step.configuration ?? projectConfiguration(profile, step.action),
    steamBranch: (step.steamBranch ?? profile.steamConfig.setLiveBranch).trim(),
  };
}

/** What a run button of the project does now. */
export function resolveVerb(profile: BuildProfile, action: BuildAction): ResolvedBuildStep {
  return withSupportedPlatform(
    resolveStep(profile, getRunConfig(profile)[VERB_KEYS[action]] ?? createStep(action))
  );
}

/** Android never goes to Steam, so a step that starts uploading falls back to Windows. */
export function withSupportedPlatform<T extends BuildStep>(step: T): T {
  const isUnsupported = step.action !== "build" && step.platform === "Android";
  return isUnsupported ? { ...step, platform: BUILD_PLATFORMS[0] } : step;
}

/** Depots a step uploads, by id. */
export function resolveDepotIds(profile: BuildProfile, step: BuildStep): string[] {
  return step.steamDepotIds.length > 0
    ? step.steamDepotIds
    : profile.steamConfig.depots.filter((depot) => depot.enabled).map((depot) => depot.id);
}

/**
 * Remembers a choice made on a run button. The build button and the branch of build + Steam are the
 * defaults of the project too, so the chips, the schedules and the surfaces show the same values.
 */
export function withVerbChoice(
  profile: BuildProfile,
  action: BuildAction,
  change: BuildStepChange
): BuildProfile {
  const runConfig = pinVerbs(profile);
  const key = VERB_KEYS[action];
  const step: BuildStep = { ...(runConfig[key] ?? createStep(action)), ...change, source: null };
  const next: BuildProfile = { ...profile, runConfig: { ...runConfig, [key]: step } };

  if (action === "build") return withProjectTarget(next, step);
  if (action === "build_and_steam") return withProjectDestination(next, step);
  return next;
}

/** Writes down the target of every button, so changing one never changes the others. */
function pinVerbs(profile: BuildProfile): ProjectRunConfig {
  const runConfig = getRunConfig(profile);
  const pin = (action: BuildAction): BuildStep => {
    const { platform, configuration } = resolveVerb(profile, action);
    return { ...(runConfig[VERB_KEYS[action]] ?? createStep(action)), platform, configuration };
  };
  return {
    ...runConfig,
    build: pin("build"),
    buildAndSteam: pin("build_and_steam"),
    steamOnly: pin("steam_only"),
  };
}

function withProjectTarget(profile: BuildProfile, step: BuildStep): BuildProfile {
  const { unrealConfig } = profile;
  const buildsSeveral = getSelectedConfigurations(unrealConfig).length > 1;
  const configuration = step.configuration ?? unrealConfig.configuration;
  return {
    ...profile,
    unrealConfig: {
      ...unrealConfig,
      platform: step.platform || unrealConfig.platform,
      ...(buildsSeveral ? {} : { configuration, configurations: [configuration] }),
    },
  };
}

function withProjectDestination(profile: BuildProfile, step: BuildStep): BuildProfile {
  const { steamConfig, runConfig } = profile;
  const enabled = new Set(resolveDepotIds(profile, step));
  return {
    ...profile,
    steamConfig: {
      ...steamConfig,
      setLiveBranch: step.steamBranch ?? steamConfig.setLiveBranch,
      depots: steamConfig.depots.map((depot) => ({ ...depot, enabled: enabled.has(depot.id) })),
    },
    runConfig: {
      ...(runConfig ?? EMPTY_RUN_CONFIG),
      buildAndSteam: { ...step, steamBranch: null, steamDepotIds: [] },
    },
  };
}

/** A new sequence starts as the usual release: Shipping for everyone, Development for the test branch. */
export function createSequence(profile: BuildProfile, history: BuildHistoryEntry[]): BuildSequence {
  const { platform } = profile.unrealConfig;
  const usesSteam = profile.steamConfig.appId.trim() !== "" && platform !== "Android";
  const branches = knownSteamBranches(profile, history);
  const testBranch = branches.find((branch) => !isDefaultSteamBranch(branch)) ?? "";
  const step = (configuration: BuildConfiguration, steamBranch: string): BuildStep => ({
    ...createStep(usesSteam ? "build_and_steam" : "build", {
      platform,
      configuration,
      steamBranch: usesSteam ? steamBranch : null,
    }),
    id: crypto.randomUUID(),
  });
  const steps = [step("Shipping", DEFAULT_STEAM_BRANCH), step("Development", testBranch)];
  return { id: crypto.randomUUID(), name: automaticSequenceName(steps), steps };
}

/** `Shipping + Development`: name of a sequence nobody named. */
export function automaticSequenceName(steps: BuildStep[]): string {
  const configurations = steps.flatMap((step) => step.configuration ?? []);
  return [...new Set(configurations)].join(" + ");
}

/** Changes the steps and keeps an automatic name in line with them. */
export function withSteps(sequence: BuildSequence, steps: BuildStep[]): BuildSequence {
  const isAutomatic =
    !sequence.name.trim() || sequence.name === automaticSequenceName(sequence.steps);
  return { ...sequence, steps, name: isAutomatic ? automaticSequenceName(steps) : sequence.name };
}

export function withSequence(profile: BuildProfile, sequence: BuildSequence): BuildProfile {
  const runConfig = getRunConfig(profile);
  const exists = runConfig.sequences.some((other) => other.id === sequence.id);
  return {
    ...profile,
    runConfig: {
      ...runConfig,
      sequences: exists
        ? runConfig.sequences.map((other) => (other.id === sequence.id ? sequence : other))
        : [...runConfig.sequences, sequence],
    },
  };
}

export function withoutSequence(profile: BuildProfile, sequenceId: string): BuildProfile {
  const runConfig = getRunConfig(profile);
  return {
    ...profile,
    runConfig: {
      ...runConfig,
      sequences: runConfig.sequences.filter((sequence) => sequence.id !== sequenceId),
    },
  };
}

/** Repeats the last step with the first configuration the sequence does not have yet. */
export function createNextStep(profile: BuildProfile, steps: BuildStep[]): BuildStep {
  const last = steps[steps.length - 1] ?? createStep("build");
  const configuration =
    ALL_BUILD_CONFIGURATIONS.find((option) => !steps.some((step) => step.configuration === option)) ??
    "Shipping";
  return {
    ...resolveStep(profile, last),
    action: last.action === "steam_only" ? "build_and_steam" : last.action,
    configuration,
    source: null,
    id: crypto.randomUUID(),
  };
}

/** Position (from 1) of the earlier step that already builds the package of this one. */
export function findSharedBuild(profile: BuildProfile, steps: BuildStep[], index: number): number | null {
  const target = resolveStep(profile, steps[index]);
  const position = steps.slice(0, index).findIndex((step) => {
    const other = resolveStep(profile, step);
    return (
      other.action !== "steam_only" &&
      other.platform === target.platform &&
      other.configuration === target.configuration
    );
  });
  return position === -1 ? null : position + 1;
}

/** `Shipping → default`: what a step makes and where it goes. */
export function describeStep(step: ResolvedBuildStep): string {
  if (step.action === "build") return step.configuration;
  return `${step.configuration} → ${step.steamBranch || "Steam"}`;
}

/** Branch of a step when it is not the one the Steam chip of the card already shows. */
export function findOwnSteamBranch(profile: BuildProfile, step: ResolvedBuildStep): string | null {
  if (step.action === "build") return null;
  const projectBranch = profile.steamConfig.setLiveBranch.trim();
  const isShared = step.steamBranch.toLowerCase() === projectBranch.toLowerCase();
  return isShared ? null : step.steamBranch || "Steam";
}

/** Steam branches this project already used, starting with the ones it is set to use now. */
export function knownSteamBranches(profile: BuildProfile, history: BuildHistoryEntry[]): string[] {
  const { build, buildAndSteam, steamOnly, sequences } = getRunConfig(profile);
  const steps = [build, buildAndSteam, steamOnly, ...sequences.flatMap((sequence) => sequence.steps)];
  const candidates = [
    DEFAULT_STEAM_BRANCH,
    profile.steamConfig.setLiveBranch,
    ...steps.map((step) => step?.steamBranch),
    ...history
      .filter((entry) => entry.profileId === profile.id)
      .map((entry) => entry.steamTargetBranch ?? entry.steamBranch),
  ];
  const branches: string[] = [];
  for (const candidate of candidates) {
    const branch = candidate?.trim();
    if (branch && !branches.some((known) => known.toLowerCase() === branch.toLowerCase())) {
      branches.push(branch);
    }
  }
  return branches;
}

/** Branch the last build of the same configuration went to, so a test build is not offered to everyone. */
export function suggestSteamBranch(
  profile: BuildProfile,
  history: BuildHistoryEntry[],
  configuration: string
): string {
  const lastUpload = history.find(
    (entry) =>
      entry.profileId === profile.id &&
      entry.steamUploaded &&
      entry.configuration === configuration &&
      Boolean(entry.steamTargetBranch ?? entry.steamBranch)
  );
  return (
    lastUpload?.steamTargetBranch ??
    lastUpload?.steamBranch ??
    getRunConfig(profile)
      .sequences.flatMap((sequence) => sequence.steps)
      .find((step) => step.configuration === configuration && step.steamBranch !== null)?.steamBranch ??
    resolveVerb(profile, "steam_only").steamBranch
  );
}

/** Package the Steam-only button sends: the newest one of its platform and configuration. */
export function findNewestPackage(
  packages: PackagedBuild[],
  step: ResolvedBuildStep
): PackagedBuild | null {
  return (
    packages.find(
      (build) => build.platform === step.platform && build.configuration === step.configuration
    ) ?? null
  );
}
