import type { PipelineActionMode } from "./models";

export type BuildTriggerKind = "manual" | "queue" | "schedule" | "git_commit";

export interface BuildTrigger {
  kind: BuildTriggerKind;
  label: string;
  scheduleId?: string | null;
  commit?: string | null;
}

export type QueuedBuildStatus = "pending" | "running";

export interface QueuedBuild {
  id: string;
  profileId: string;
  profileName: string;
  mode: PipelineActionMode;
  trigger: BuildTrigger;
  enqueuedAt: string;
  status: QueuedBuildStatus;
  runId?: string | null;
}

export type QueuePausedReason = "user" | "failure" | "cancelled" | "restored";

export interface BuildQueueSnapshot {
  items: QueuedBuild[];
  paused: boolean;
  stopOnFailure: boolean;
  pausedReason?: QueuePausedReason | null;
}

export interface EnqueueBuildRequest {
  profileId: string;
  mode: PipelineActionMode;
}

export type QueueMoveDirection = "up" | "down" | "top";

export type ScheduleTrigger =
  | { kind: "daily"; time: string; weekdays: number[] }
  | { kind: "interval"; everyMinutes: number }
  | { kind: "git_commit"; pollMinutes: number };

export type ScheduleTriggerKind = ScheduleTrigger["kind"];

export interface ScheduleRuntimeState {
  lastTriggeredAt?: string | null;
  lastPolledAt?: string | null;
  lastSeenCommits: Record<string, string>;
  lastError?: string | null;
}

export interface BuildSchedule {
  id: string;
  name: string;
  enabled: boolean;
  profileIds: string[];
  mode: PipelineActionMode;
  trigger: ScheduleTrigger;
  createdAt: string;
  updatedAt: string;
  state: ScheduleRuntimeState;
}

export interface PipelineStartedEvent {
  runId: string;
  profileId: string;
  profileName: string;
  mode: PipelineActionMode;
  trigger: BuildTrigger;
}

export interface QueueDispatchFailedEvent {
  itemId: string;
  profileName: string;
  error: string;
}
