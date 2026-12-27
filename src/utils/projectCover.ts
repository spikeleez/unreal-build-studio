import type { BuildProfile } from "../types/models";

export interface GeneratedCoverPalette {
  id: string;
  from: string;
  to: string;
  angleDeg: number;
}

/**
 * Curated Figma-matched rich project cover gradients (Kukoos, Orbit, Ember + complementary presets).
 * Designed so every project in the Hub automatically receives a unique unused gradient when it
 * has no custom PNG thumbnail set inside Unreal's Project Settings.
 */
export const GENERATED_COVER_PALETTES: GeneratedCoverPalette[] = [
  { id: "sky-rose", from: "#0ea5e9", to: "#f43f5e", angleDeg: 134 },
  { id: "midnight-cyan", from: "#0f172a", to: "#00b4d8", angleDeg: 134 },
  { id: "rust-ember", from: "#7c2d12", to: "#ea580c", angleDeg: 134 },
  { id: "indigo-violet", from: "#312e81", to: "#a855f7", angleDeg: 136 },
  { id: "forest-emerald", from: "#064e3b", to: "#10b981", angleDeg: 134 },
  { id: "crimson-gold", from: "#881337", to: "#f59e0b", angleDeg: 138 },
  { id: "plum-pink", from: "#581c87", to: "#ec4899", angleDeg: 132 },
  { id: "cobalt-ice", from: "#1e3a8a", to: "#38bdf8", angleDeg: 134 },
  { id: "slate-copper", from: "#1e293b", to: "#f97316", angleDeg: 135 },
  { id: "olive-lime", from: "#14532d", to: "#84cc16", angleDeg: 134 },
];

const STORAGE_KEY = "ubs_project_cover_palette_map_v1";
const sessionAssignments = new Map<string, number>();

function loadStoredAssignments(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function persistAssignment(key: string, paletteIndex: number): void {
  sessionAssignments.set(key, paletteIndex);
  try {
    const map = loadStoredAssignments();
    map[key] = paletteIndex;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getProjectCoverShortName(name: string): string {
  const clean = name.trim();
  if (!clean) return "UEPROJ";

  // Match Figma pattern: "Kukoos Overflow" -> "KUKOOS", "Orbit" -> "ORBIT", "Ember Arena" -> "EMBER"
  const words = clean.split(/[\s_\-]+/).filter(Boolean);
  if (words.length >= 2) {
    const first = words[0].replace(/[^A-Za-z0-9]/g, "");
    if (first.length >= 3) {
      return first.slice(0, 8).toUpperCase();
    }
    const combined = `${first}${words[1].replace(/[^A-Za-z0-9]/g, "")}`;
    return (combined || clean).slice(0, 8).toUpperCase();
  }
  const single = clean.replace(/[^A-Za-z0-9]/g, "");
  return (single || clean).slice(0, 8).toUpperCase();
}

/** `Lost Beacon`, `LostBeacon` and `lost_beacon` are all `LB`; a single word gives its first two letters. */
export function getProjectInitials(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const initials = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "UE").slice(0, 2);
  return initials.toUpperCase();
}

function projectCoverStorageKey(profile: Pick<BuildProfile, "id" | "uprojectPath">): string {
  const pathKey = profile.uprojectPath.trim().replace(/\//g, "\\").toLowerCase();
  return pathKey || profile.id;
}

/**
 * Resolves a unique gradient palette index for every project in the workspace, ensuring
 * no two active projects share the same background palette whenever unused palettes exist.
 */
export function resolveUniqueProjectCoverMap(
  profiles: Pick<BuildProfile, "id" | "uprojectPath">[]
): Record<string, GeneratedCoverPalette> {
  const stored = loadStoredAssignments();
  const usedIndices = new Set<number>();
  const result: Record<string, GeneratedCoverPalette> = {};
  const total = GENERATED_COVER_PALETTES.length;

  for (const p of profiles) {
    const key = projectCoverStorageKey(p);
    let idx: number | undefined = sessionAssignments.get(key) ?? stored[key];

    if (
      typeof idx !== "number" ||
      idx < 0 ||
      idx >= total ||
      (usedIndices.has(idx) && usedIndices.size < total)
    ) {
      const available = [];
      for (let i = 0; i < total; i++) {
        if (!usedIndices.has(i)) available.push(i);
      }
      if (available.length > 0) {
        // Deterministic spread across available unused slots; random jitter on collision
        const pick = available[stableHash(key) % available.length];
        idx = pick;
      } else {
        idx = stableHash(key) % total;
      }
      persistAssignment(key, idx);
    } else if (!sessionAssignments.has(key)) {
      sessionAssignments.set(key, idx);
    }

    usedIndices.add(idx);
    result[p.id] = GENERATED_COVER_PALETTES[idx];
  }

  return result;
}

export function resolveSingleProjectCoverPalette(
  profile: Pick<BuildProfile, "id" | "uprojectPath">,
  allProfiles?: Pick<BuildProfile, "id" | "uprojectPath">[]
): GeneratedCoverPalette {
  if (allProfiles && allProfiles.length > 0) {
    const map = resolveUniqueProjectCoverMap(allProfiles);
    if (map[profile.id]) return map[profile.id];
  }
  const key = projectCoverStorageKey(profile);
  const stored = loadStoredAssignments();
  const idx =
    sessionAssignments.get(key) ??
    stored[key] ??
    stableHash(key) % GENERATED_COVER_PALETTES.length;
  return GENERATED_COVER_PALETTES[idx % GENERATED_COVER_PALETTES.length];
}
