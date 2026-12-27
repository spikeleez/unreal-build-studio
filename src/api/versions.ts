import { invoke } from "@tauri-apps/api/core";
import type { BuildProfile } from "../types/models";
import type { VersionChoice, VersionOutlook, VersionPreview } from "../types/versions";

export const versionsApi = {
  /** `refresh` visits the team's Google Drive folder; without it the last visit is used. */
  outlook: (profile: BuildProfile, refresh: boolean) =>
    invoke<VersionOutlook>("get_version_outlook", { profile, refresh }),
  preview: (profile: BuildProfile, choice: VersionChoice) =>
    invoke<VersionPreview>("preview_version_choice", { profile, choice }),
};
