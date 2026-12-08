import { invoke } from "@tauri-apps/api/core";
import type {
  BuildQueueSnapshot,
  BuildSchedule,
  EnqueueBuildRequest,
  QueueMoveDirection,
  ScheduleBranchCatalog,
} from "../types/automation";

export const automationApi = {
  getBuildQueue: () => invoke<BuildQueueSnapshot>("get_build_queue"),
  enqueueProfileBuilds: (requests: EnqueueBuildRequest[]) =>
    invoke<BuildQueueSnapshot>("enqueue_profile_builds", { requests }),
  removeQueuedBuild: (itemId: string) =>
    invoke<BuildQueueSnapshot>("remove_queued_build", { itemId }),
  moveQueuedBuild: (itemId: string, direction: QueueMoveDirection) =>
    invoke<BuildQueueSnapshot>("move_queued_build", { itemId, direction }),
  clearBuildQueue: () => invoke<BuildQueueSnapshot>("clear_build_queue"),
  setBuildQueuePaused: (paused: boolean) =>
    invoke<BuildQueueSnapshot>("set_build_queue_paused", { paused }),
  setBuildQueueStopOnFailure: (stopOnFailure: boolean) =>
    invoke<BuildQueueSnapshot>("set_build_queue_stop_on_failure", { stopOnFailure }),

  listBuildSchedules: () => invoke<BuildSchedule[]>("list_build_schedules"),
  saveBuildSchedule: (schedule: BuildSchedule) =>
    invoke<BuildSchedule[]>("save_build_schedule", { schedule }),
  deleteBuildSchedule: (id: string) => invoke<BuildSchedule[]>("delete_build_schedule", { id }),
  setBuildScheduleEnabled: (id: string, enabled: boolean) =>
    invoke<BuildSchedule[]>("set_build_schedule_enabled", { id, enabled }),
  runBuildScheduleNow: (id: string) => invoke<number>("run_build_schedule_now", { id }),
  inspectScheduleBranches: (profileIds: string[], fetchRemoteRefs = false) =>
    invoke<ScheduleBranchCatalog>("inspect_schedule_branches", {
      profileIds,
      fetchRemoteRefs,
    }),
};
