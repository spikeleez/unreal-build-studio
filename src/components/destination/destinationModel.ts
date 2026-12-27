import type { Translate } from "../../app/types";
import type { BuildProfile, GlobalSettings, OutputDestinationMode } from "../../types/models";

export interface DestinationSummary {
  kind: OutputDestinationMode;
  /** Short name for the chip. */
  label: string;
  /** Whole path, for tooltips. */
  path: string;
  /** What is missing before a build can use it, or null. */
  problem: string | null;
}

/** Folder `output_mgr::resolve_root_dir` uses when none was chosen. */
const FALLBACK_BUILDS_FOLDER = "UnrealSteamBuilds";

function lastSegment(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

export function describeDestination(
  profile: BuildProfile,
  settings: GlobalSettings,
  t: Translate
): DestinationSummary {
  const cloud = profile.outputConfig.cloudTarget;
  if (cloud?.mode === "google_drive") {
    const accountKnown = (settings.cloudAccounts ?? []).some((a) => a.id === cloud.accountId);
    return {
      kind: "google_drive",
      label: cloud.folderName || "Google Drive",
      path: cloud.folderPathLabel || cloud.folderName || "Google Drive",
      problem: !accountKnown
        ? t("Conecte a conta do Google Drive", "Connect the Google Drive account")
        : !cloud.folderId
          ? t("Escolha a pasta no Google Drive", "Choose the Google Drive folder")
          : null,
    };
  }
  const root = profile.outputConfig.outputRootDir.trim();
  return {
    kind: "manual",
    label: lastSegment(root || FALLBACK_BUILDS_FOLDER),
    path: root || `%USERPROFILE%\\${FALLBACK_BUILDS_FOLDER}`,
    problem: null,
  };
}
