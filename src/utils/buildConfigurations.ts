import type { BuildConfiguration, BuildProfile, UnrealBuildConfig } from "../types/models";

export const ALL_BUILD_CONFIGURATIONS: readonly BuildConfiguration[] = [
  "Shipping",
  "Development",
  "DebugGame",
  "Test",
];

/** The configuration a name stands for, or null when it is not one of them. */
export function toBuildConfiguration(name: string): BuildConfiguration | null {
  return ALL_BUILD_CONFIGURATIONS.find((configuration) => configuration === name) ?? null;
}

/** Ordered, deduplicated list of build configurations selected on a profile (always >= 1). */
export function getSelectedConfigurations(uc: UnrealBuildConfig): BuildConfiguration[] {
  const out: BuildConfiguration[] = [];
  for (const cfg of uc.configurations ?? []) {
    if (ALL_BUILD_CONFIGURATIONS.includes(cfg) && !out.includes(cfg)) {
      out.push(cfg);
    }
  }
  if (out.length === 0) {
    out.push(uc.configuration);
  }
  return out;
}

/** Returns an updated profile with `configurations` normalized and primary `configuration` in sync. */
export function withSelectedConfigurations(
  profile: BuildProfile,
  next: BuildConfiguration[]
): BuildProfile {
  const cleaned: BuildConfiguration[] = [];
  for (const cfg of next) {
    if (ALL_BUILD_CONFIGURATIONS.includes(cfg) && !cleaned.includes(cfg)) {
      cleaned.push(cfg);
    }
  }
  const effective = cleaned.length > 0 ? cleaned : [profile.unrealConfig.configuration];
  return {
    ...profile,
    unrealConfig: {
      ...profile.unrealConfig,
      configuration: effective[0],
      configurations: effective,
    },
  };
}

/** Concise label for buttons, dropdown triggers, and toasts. */
export function formatConfigurationsLabel(configs: readonly BuildConfiguration[]): string {
  if (configs.length === 0) return "Shipping";
  if (configs.length === 1) return configs[0];
  if (configs.length === 2) return `${configs[0]} + ${configs[1]}`;
  return `${configs[0]} + ${configs[1]} +${configs.length - 2}`;
}

/**
 * Configuration that runs the Steam stage when several are built in one go.
 * Mirrors queue_dispatcher::expand_requests_for_configurations.
 */
export function getSteamUploadConfiguration(
  configs: readonly BuildConfiguration[]
): BuildConfiguration {
  return configs.includes("Shipping") ? "Shipping" : configs[0] ?? "Shipping";
}

export type QuickBuildPlatform = "Win64" | "Android" | "Linux";

export function resolveQuickBuildPlatform(uc: UnrealBuildConfig): QuickBuildPlatform {
  return uc.platform === "Android" || uc.platform === "Linux" ? uc.platform : "Win64";
}
