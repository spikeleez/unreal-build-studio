export type PluginContents = "ready_to_use" | "source_only";

export interface PluginPackageConfig {
  /** Engines of the last package, repeated by the button of the card. */
  engineIds: string[];
  /** Game platforms compiled besides the Windows editor. */
  platforms: string[];
  contents: PluginContents;
  createZip: boolean;
  strictIncludes: boolean;
  unversioned: boolean;
  /** Empty uses the default builds folder. */
  outputRootDir: string;
  extraArgs: string;
}

export interface PluginProfile {
  id: string;
  name: string;
  upluginPath: string;
  createdAt: string;
  updatedAt: string;
  packageConfig: PluginPackageConfig;
}

export interface PluginDependency {
  name: string;
  /** Empty when the plugin is not beside this one, so it has to come with the engine. */
  upluginPath: string;
}

/** What is read from the plugin folder every time the Hub shows it. */
export interface PluginInspection {
  friendlyName: string;
  version: string;
  /** Null for a plugin without an icon, or with the one of the Unreal templates. */
  iconDataUrl: string | null;
  hasCode: boolean;
  dependencies: PluginDependency[];
}

export interface PluginCopy {
  upluginPath: string;
  projectName: string;
  version: string;
}

/** One plugin found on the PC, with every project that carries a copy of it. */
export interface DiscoveredPlugin {
  friendlyName: string;
  iconDataUrl: string | null;
  /** Newest first. */
  copies: PluginCopy[];
}

export interface PluginEngineTarget {
  engineId: string;
  engineVersion: string;
}
