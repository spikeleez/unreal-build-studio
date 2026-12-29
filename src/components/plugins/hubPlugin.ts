import type { BuildHistoryEntry } from "../../types/models";
import type { PluginInspection, PluginProfile } from "../../types/plugins";
import { getParentDir } from "../../utils/paths";

/** Everything a plugin card knows, like `HubProject` for a project. */
export interface HubPlugin {
  plugin: PluginProfile;
  displayName: string;
  pluginDir: string;
  version: string;
  iconUrl: string | null;
  hasCode: boolean;
  dependencies: PluginInspection["dependencies"];
  /** The `.uplugin` was moved, deleted or is on a disconnected drive. */
  isMissing: boolean;
  lastRun: BuildHistoryEntry | null;
  isRunning: boolean;
}

export interface PluginSlotProps {
  plugin: HubPlugin;
}

/** `info` is undefined while it is being read, and null when the plugin could not be read. */
export function toHubPlugin(
  plugin: PluginProfile,
  info: PluginInspection | null | undefined,
  history: BuildHistoryEntry[],
  isRunning: boolean
): HubPlugin {
  return {
    plugin,
    displayName: info?.friendlyName || plugin.name,
    pluginDir: getParentDir(plugin.upluginPath),
    version: info?.version ?? "",
    iconUrl: info?.iconDataUrl ?? null,
    hasCode: info?.hasCode ?? false,
    dependencies: info?.dependencies ?? [],
    isMissing: info === null,
    lastRun: history.find((entry) => entry.profileId === plugin.id) ?? null,
    isRunning,
  };
}
