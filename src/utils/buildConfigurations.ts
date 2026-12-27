import type { BuildConfiguration, UnrealBuildConfig } from "../types/models";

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
