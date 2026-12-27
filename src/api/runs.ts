import { invoke } from "@tauri-apps/api/core";
import type { RunReceipt, ScheduleBuildOverrides } from "../types/automation";
import type { BuildHistoryEntry, BuildStep, PackagedBuild } from "../types/models";

export const runsApi = {
  /** Runs every step now, or after the builds already running. The project must be saved. */
  runSteps: (
    profileId: string,
    steps: BuildStep[],
    name = "",
    overrides: ScheduleBuildOverrides | null = null
  ) => invoke<RunReceipt>("run_build_steps", { profileId, steps, name, overrides }),
  runSequence: (
    profileId: string,
    sequenceId: string,
    overrides: ScheduleBuildOverrides | null = null
  ) => invoke<RunReceipt>("run_build_sequence", { profileId, sequenceId, overrides }),
  /** Starts a run again. A build that is already packaged is only uploaded. */
  retry: (entryId: string) => invoke<RunReceipt>("retry_build", { entryId }),

  listPackages: (profileId: string) =>
    invoke<PackagedBuild[]>("list_packaged_builds", { profileId }),
  /** Builds that teammates left in the cloud folder of the project. Reads the cloud, so it can be slow. */
  listCloudPackages: (profileId: string) =>
    invoke<PackagedBuild[]>("list_cloud_packages", { profileId }),
  /** Puts an uploaded build on the default branch, or finds out that it is already there. */
  releaseToDefault: (entryId: string) =>
    invoke<BuildHistoryEntry[]>("release_build_to_default", { entryId }),
  /** Records that the build was published by hand on the Steamworks site. */
  confirmOnDefault: (entryId: string) =>
    invoke<BuildHistoryEntry[]>("confirm_build_on_default", { entryId }),
};
