import type { DiscoveredPlugin } from "../types/plugins";
import { normalizePathKey } from "./paths";

export interface DetectedPlugin {
  key: string;
  plugin: DiscoveredPlugin;
  /** The Hub has a copy of it, from any project. */
  inHub: boolean;
}

export function toDetectedPlugins(
  found: readonly DiscoveredPlugin[],
  pathsInHub: readonly string[]
): DetectedPlugin[] {
  const known = new Set(pathsInHub.map(normalizePathKey));
  const items = found.map((plugin) => {
    const keys = plugin.copies.map((copy) => normalizePathKey(copy.upluginPath));
    return { key: keys[0] ?? "", plugin, inHub: keys.some((key) => known.has(key)) };
  });
  return [...items.filter((item) => !item.inHub), ...items.filter((item) => item.inHub)];
}

export function matchesPluginSearch({ plugin }: DetectedPlugin, search: string): boolean {
  const query = search.trim().toLowerCase();
  if (!query) return true;
  return [plugin.friendlyName, ...plugin.copies.map((copy) => copy.projectName)].some((text) =>
    text.toLowerCase().includes(query)
  );
}
