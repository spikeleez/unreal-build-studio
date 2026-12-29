import type { BuildHistoryEntry, EngineInstallation } from "../types/models";
import type { PluginProfile } from "../types/plugins";

export const PLUGIN_PLATFORMS = ["Win64", "Linux", "Android"] as const;

/** Plugins are packaged for others to install, which only the engines of the Epic launcher can guarantee. */
export function pluginEngines(engines: readonly EngineInstallation[]): EngineInstallation[] {
  return engines.filter((engine) => engine.isLauncher);
}

/** Engines of the last package that are still in the Hub. */
export function rememberedEngines(
  plugin: PluginProfile,
  engines: readonly EngineInstallation[]
): EngineInstallation[] {
  const ids = new Set(plugin.packageConfig.engineIds);
  return pluginEngines(engines).filter((engine) => ids.has(engine.id));
}

/** `5.9` for `5.9.0`: packages of a plugin work in every patch of the engine. */
export function engineSeries(version: string): string {
  return version.split(".").slice(0, 2).join(".");
}

export function engineSeriesLabel(version: string): string {
  return `UE ${engineSeries(version)}`;
}

export function isPluginRun(entry: BuildHistoryEntry): boolean {
  return entry.request?.mode === "plugin_package";
}

/** Chosen engines that would leave out some of the chosen platforms, with what each one lacks. */
export function missingPlatforms(
  engines: readonly EngineInstallation[],
  platforms: readonly string[]
): { engine: EngineInstallation; platforms: string[] }[] {
  return engines
    .map((engine) => ({
      engine,
      platforms: platforms.filter((platform) => !engine.gamePlatforms.includes(platform)),
    }))
    .filter((item) => item.platforms.length > 0);
}

/** Last run of the plugin on one engine. */
export function lastRunOnEngine(
  history: readonly BuildHistoryEntry[],
  pluginId: string,
  engineId: string
): BuildHistoryEntry | null {
  return (
    history.find(
      (entry) =>
        entry.profileId === pluginId && entry.request?.pluginTarget?.engineId === engineId
    ) ?? null
  );
}
