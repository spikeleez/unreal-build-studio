import { invoke } from "@tauri-apps/api/core";
import type { RunReceipt } from "../types/automation";
import type { DiscoveredPlugin, PluginInspection, PluginProfile } from "../types/plugins";

export const pluginsApi = {
  list: () => invoke<PluginProfile[]>("list_plugins"),
  /** Refuses a `.uplugin` that is already in the Hub. */
  add: (upluginPath: string) => invoke<PluginProfile>("add_plugin", { upluginPath }),
  save: (plugin: PluginProfile) => invoke<PluginProfile>("save_plugin", { plugin }),
  remove: (pluginIds: string[]) => invoke<PluginProfile[]>("remove_plugins", { pluginIds }),
  inspect: (upluginPath: string) => invoke<PluginInspection>("inspect_plugin", { upluginPath }),
  /** Plugins inside the Unreal projects of the PC, one entry for each plugin. */
  discover: (extraRoots: string[] = []) =>
    invoke<DiscoveredPlugin[]>("discover_plugins", { extraRoots }),
  previewOutput: (pluginId: string, engineId: string) =>
    invoke<string>("preview_plugin_output", { pluginId, engineId }),
  /** One package for each engine, now or after the builds already running. */
  package: (pluginId: string, engineIds: string[]) =>
    invoke<RunReceipt>("package_plugin", { pluginId, engineIds }),
};
