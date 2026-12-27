import { invoke } from "@tauri-apps/api/core";
import type { VersionChoice, VersionOutlook, VersionPreview } from "../types/versions";

export const versionsApi = {
  /** `refresh` visits the team's Google Drive folder; without it the last visit is used. */
  outlook: (profileId: string, refresh: boolean) =>
    invoke<VersionOutlook>("get_version_outlook", { profileId, refresh }),
  preview: (profileId: string, choice: VersionChoice) =>
    invoke<VersionPreview>("preview_version_choice", { profileId, choice }),
};
