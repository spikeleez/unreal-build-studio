import type { Translate } from "../../app/types";
import type {
  BuildSchedule,
  ScheduleBuildOverrides,
  ScheduleTrigger,
  ScheduleTriggerKind,
} from "../../types/automation";
import type { BuildProfile, PipelineActionMode } from "../../types/models";
import { scheduleTriggerSummary } from "../../utils/automationLabels";

export const DEFAULT_TRIGGERS: Readonly<Record<ScheduleTriggerKind, ScheduleTrigger>> = {
  daily: { kind: "daily", time: "02:00", weekdays: [] },
  interval: { kind: "interval", everyMinutes: 120 },
  git_commit: { kind: "git_commit", pollMinutes: 5 },
};

const NO_OVERRIDES: ScheduleBuildOverrides = { onlyIfNewCommits: false };

export function createSchedule(profile: BuildProfile): BuildSchedule {
  return {
    id: "",
    name: "",
    enabled: true,
    profileIds: [profile.id],
    mode: profile.steamConfig.appId.trim() ? "full_pipeline" : "unreal_only",
    trigger: DEFAULT_TRIGGERS.daily,
    overrides: NO_OVERRIDES,
    sequenceId: null,
    createdAt: "",
    updatedAt: "",
    state: { lastSeenCommits: {} },
  };
}

/** Copy that is saved as a new schedule. */
export function duplicateSchedule(schedule: BuildSchedule, t: Translate): BuildSchedule {
  return {
    ...schedule,
    id: "",
    name: `${schedule.name} (${t("cópia", "copy")})`,
    createdAt: "",
    updatedAt: "",
    state: { lastSeenCommits: {} },
  };
}

export interface ScheduleCapabilities {
  usesUnreal: boolean;
  packages: boolean;
  usesSteam: boolean;
  usesBranch: boolean;
}

const CAPABILITIES: Readonly<Partial<Record<PipelineActionMode, ScheduleCapabilities>>> = {
  full_pipeline: { usesUnreal: true, packages: true, usesSteam: true, usesBranch: true },
  unreal_only: { usesUnreal: true, packages: true, usesSteam: false, usesBranch: true },
  steam_only: { usesUnreal: false, packages: false, usesSteam: true, usesBranch: false },
  compile_cpp: { usesUnreal: true, packages: false, usesSteam: false, usesBranch: true },
  git_only: { usesUnreal: false, packages: false, usesSteam: false, usesBranch: true },
};

const NO_CAPABILITIES: ScheduleCapabilities = {
  usesUnreal: false,
  packages: false,
  usesSteam: false,
  usesBranch: false,
};

/** Which options make sense for what the schedule runs. The steps of a sequence bring their own. */
export function scheduleCapabilities(schedule: BuildSchedule): ScheduleCapabilities {
  if (schedule.sequenceId) return { ...NO_CAPABILITIES, usesBranch: true };
  return CAPABILITIES[schedule.mode] ?? NO_CAPABILITIES;
}

/** Drops empty texts and options that do not apply, and names a schedule left without a name. */
export function toSavedSchedule(draft: BuildSchedule, t: Translate): BuildSchedule {
  const overrides = draft.overrides ?? NO_OVERRIDES;
  const can = scheduleCapabilities(draft);
  const branch = can.usesBranch ? overrides.branch?.trim() || null : null;
  return {
    ...draft,
    name: draft.name.trim() || scheduleTriggerSummary(draft.trigger, t, branch),
    overrides: {
      ...overrides,
      branch,
      configuration: can.usesUnreal ? overrides.configuration ?? null : null,
      cleanBuild: can.packages ? overrides.cleanBuild ?? null : null,
      createZip: can.packages ? overrides.createZip ?? null : null,
      steamLiveBranch: can.usesSteam ? overrides.steamLiveBranch?.trim() ?? null : null,
      steamPreviewOnly: can.usesSteam ? overrides.steamPreviewOnly ?? null : null,
      onlyIfNewCommits:
        can.usesBranch && draft.trigger.kind !== "git_commit" && Boolean(overrides.onlyIfNewCommits),
    },
  };
}
