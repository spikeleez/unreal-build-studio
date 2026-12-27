import type { EngineInstallation, GlobalSettings } from "../types/models";
import { normalizePathKey } from "./paths";

export function computeVisibleEngines(
  engines: EngineInstallation[],
  settings: GlobalSettings
): EngineInstallation[] {
  const hiddenSet = new Set(
    (settings.hiddenEngines || []).map((p) => normalizePathKey(p)).filter(Boolean)
  );
  const visible = engines.filter(
    (e) => !hiddenSet.has(normalizePathKey(e.installDir))
  );
  const orderList = (settings.engineOrder || [])
    .map((p) => normalizePathKey(p))
    .filter(Boolean);
  if (orderList.length === 0) return visible;

  const orderIndex = new Map<string, number>();
  orderList.forEach((key, idx) => orderIndex.set(key, idx));

  return [...visible].sort((a, b) => {
    const ka = normalizePathKey(a.installDir);
    const kb = normalizePathKey(b.installDir);
    const ia = orderIndex.has(ka) ? orderIndex.get(ka)! : Number.MAX_SAFE_INTEGER;
    const ib = orderIndex.has(kb) ? orderIndex.get(kb)! : Number.MAX_SAFE_INTEGER;
    if (ia !== ib) return ia - ib;
    return (
      b.majorVersion - a.majorVersion ||
      b.minorVersion - a.minorVersion ||
      b.patchVersion - a.patchVersion
    );
  });
}
