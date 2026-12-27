import type {
  AppLanguage,
  BuildProfile,
  EngineInstallation,
  GitRepoStatus,
  GitSubmoduleSyncResult,
  ProfileAccentColor,
  ProjectEngineKind,
  ThemeMode,
} from "../types/models";

export function normalizeThemeMode(val?: string | null): ThemeMode {
  if (val === "light") return "light";
  if (val === "onyx") return "onyx";
  return "dark";
}

export interface AccentMeta {
  id: ProfileAccentColor;
  label: string;
  labelEn: string;
  hex: string;
  hexMid: string;
  hexEnd: string;
  darkTextOnAccent: boolean;
}

export const PROFILE_ACCENTS: AccentMeta[] = [
  { id: "mint", label: "Esmeralda Aurora", labelEn: "Aurora Emerald", hex: "#10b981", hexMid: "#14b8a6", hexEnd: "#38bdf8", darkTextOnAccent: true },
  { id: "blue", label: "Oceano Safira", labelEn: "Sapphire Ocean", hex: "#06b6d4", hexMid: "#3b82f6", hexEnd: "#6366f1", darkTextOnAccent: false },
  { id: "purple", label: "Violeta Cósmico", labelEn: "Cosmic Violet", hex: "#8b5cf6", hexMid: "#c026d3", hexEnd: "#f472b6", darkTextOnAccent: false },
  { id: "pink", label: "Espectro Neon", labelEn: "Neon Spectrum", hex: "#ec4899", hexMid: "#f43f5e", hexEnd: "#fb923c", darkTextOnAccent: false },
  { id: "orange", label: "Âmbar Solar", labelEn: "Solar Amber", hex: "#f97316", hexMid: "#fb923c", hexEnd: "#facc15", darkTextOnAccent: true },
  { id: "yellow", label: "Ouro Estelar", labelEn: "Stellar Gold", hex: "#eab308", hexMid: "#f59e0b", hexEnd: "#fde047", darkTextOnAccent: true },
  { id: "ruby", label: "Rubi Carmim", labelEn: "Crimson Ruby", hex: "#ef4444", hexMid: "#e11d48", hexEnd: "#fb7185", darkTextOnAccent: false },
  { id: "titanium", label: "Titânio Prisma", labelEn: "Prism Titanium", hex: "#94a3b8", hexMid: "#cbd5e1", hexEnd: "#38bdf8", darkTextOnAccent: true },
];

export function getAccentMeta(id?: ProfileAccentColor): AccentMeta {
  return PROFILE_ACCENTS.find((a) => a.id === id) ?? PROFILE_ACCENTS[0];
}

export function formatBytes(bytes: number, lang: AppLanguage = "pt-BR"): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const formatted =
    idx >= 2
      ? lang === "en"
        ? value.toFixed(1)
        : value.toFixed(1).replace(".", ",")
      : value.toFixed(0);
  return `${formatted} ${units[idx]}`;
}

export function formatDurationSecs(secs: number): string {
  if (!Number.isFinite(secs) || secs < 0) return "0s";
  const total = Math.round(secs);
  if (total < 60) return `${total}s`;
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const rem = total % 60;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m ${String(rem).padStart(2, "0")}s`;
}

export function formatDatePtBr(iso?: string, lang: AppLanguage = "pt-BR"): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const formatted = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
  return lang === "en" ? formatted : formatted.replace(" de ", " ").replace(".", "");
}

export function formatDateShortDay(iso?: string, lang: AppLanguage = "pt-BR"): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const formatted = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
  return lang === "en" ? formatted : formatted.replace(/ de /g, " ").replace(".", "");
}

export function formatRelativePtBr(iso?: string, lang: AppLanguage = "pt-BR"): string {
  if (!iso) return lang === "en" ? "no records" : "sem registros";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const diffMs = Date.now() - d.getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return lang === "en" ? "just now" : "agora";
  if (mins < 60) return lang === "en" ? `${mins}m ago` : `há ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return lang === "en"
      ? `${hours}h ago`
      : `há ${hours} ${hours === 1 ? "hora" : "horas"}`;
  }
  const days = Math.floor(hours / 24);
  return lang === "en"
    ? `${days} ${days === 1 ? "day" : "days"} ago`
    : `há ${days} ${days === 1 ? "dia" : "dias"}`;
}

export function formatVersionString(profile: BuildProfile): string {
  const { major, minor, patch, buildNumber, preRelease, versionTemplate } =
    profile.versionConfig;
  let base = (versionTemplate || "{major}.{minor}.{patch}")
    .replace("{major}", String(major))
    .replace("{minor}", String(minor))
    .replace("{patch}", String(patch))
    .replace("{build}", String(buildNumber));
  if (!base.trim()) {
    base = `${major}.${minor}.${patch}`;
  }
  const pre = preRelease.trim();
  if (pre && !base.includes(pre)) {
    return `${base}-${pre}`;
  }
  return base;
}

export function resolveEngineForProfile(
  profile: BuildProfile,
  engines: EngineInstallation[],
  association: string
): EngineInstallation | null {
  const override = profile.engineIdOverride?.trim();
  if (override) {
    const exact = engines.find(
      (e) =>
        e.id.toLowerCase() === override.toLowerCase() ||
        e.installDir.toLowerCase() === override.toLowerCase() ||
        e.version.toLowerCase() === override.toLowerCase()
    );
    if (exact) return exact;
  }
  // Mirrors unreal::resolve_engine_for_project: no fallback to another install, an
  // unresolved project stays unlinked until the user picks its engine.
  return engines.find((e) => engineMatchesAssociation(e, association)) ?? null;
}

/** Mirrors unreal::engine_matches_association in the backend. */
export function engineMatchesAssociation(
  engine: EngineInstallation,
  association: string
): boolean {
  const assoc = association.trim();
  if (!assoc) return false;
  if (engine.id.toLowerCase() === assoc.toLowerCase()) return true;
  if (classifyEngineAssociation(assoc) !== "launcher") return false;
  const [major, minor] = assoc.split(".").map((part) => Number(part));
  return major === engine.majorVersion && minor === engine.minorVersion;
}

/** Mirrors discovery::classify_engine_association in the backend. */
export function classifyEngineAssociation(association: string): ProjectEngineKind {
  return /^\d+\.\d+(\.\d+)*$/.test(association.trim()) ? "launcher" : "source";
}

export function stripRemotePrefix(name: string, isRemote: boolean): string {
  if (!isRemote) return name;
  const idx = name.indexOf("/");
  return idx >= 0 ? name.slice(idx + 1) : name;
}

export function formatCheckoutBranchMessage(
  branch: string,
  status: GitRepoStatus,
  t: (pt: string, en: string) => string
): string {
  if (status.submoduleWarning) {
    return t(
      `Branch alterada para "${branch}", mas houve aviso nos submódulos: ${status.submoduleWarning}`,
      `Switched branch to "${branch}", with a submodule warning: ${status.submoduleWarning}`
    );
  }
  if (status.hasSubmodules) {
    return t(
      `Branch alterada para "${branch}" e submódulos sincronizados.`,
      `Switched branch to "${branch}" and synced submodules.`
    );
  }
  return t(
    `Branch alterada para "${branch}".`,
    `Switched branch to "${branch}".`
  );
}

export function formatSubmoduleSyncMessage(
  res: GitSubmoduleSyncResult,
  t: (pt: string, en: string) => string
): string {
  if (!res.hasSubmodules || res.totalSubmodules === 0) {
    return t(
      "Nenhum submódulo configurado neste repositório.",
      "No submodules configured in this repository."
    );
  }
  if (res.repairedPaths.length > 0) {
    return t(
      `Submódulos atualizados (${res.totalSubmodules}) · ${res.repairedPaths.length} problema(s) resolvido(s).`,
      `Submodules updated (${res.totalSubmodules}) · ${res.repairedPaths.length} issue(s) resolved.`
    );
  }
  return t(
    `Submódulos atualizados (${res.totalSubmodules}).`,
    `Submodules updated (${res.totalSubmodules}).`
  );
}

export function buildSteamRecommendedUnrealConfig(
  current: BuildProfile["unrealConfig"],
  options?: { forceShipping?: boolean }
): BuildProfile["unrealConfig"] {
  return {
    ...current,
    ...(options?.forceShipping ? { configuration: "Shipping" } : {}),
    distribution: false,
    stepBuild: true,
    stepCook: true,
    stepStage: true,
    stepPackage: true,
    stepArchive: true,
    pak: true,
    iostore: true,
    compressed: true,
    makeBinaryConfig: false,
    prereqs: true,
    noBootstrapExe: false,
    crashReporter: false,
    clean: false,
    incrementalCook: false,
    iterativeDeploy: false,
    noCleanStage: false,
    fastCook: false,
    noDebugInfo: true,
    separateDebugInfo: false,
    mapFile: false,
    skipCookingEditorContent: false,
    ignoreCookErrors: false,
    ignoreLightMapErrors: false,
    cookPartialGc: false,
    noxge: true,
    unattended: true,
    utf8Output: true,
    zenStore: false,
    ubtArgs: "",
    additionalBuildOptions: "",
    additionalCookerOptions: "",
    additionalPakOptions: "",
    cmdline: "",
  };
}

export function getEngineFolderLabel(engine: EngineInstallation): string {
  const parts = engine.installDir.replace(/\//g, "\\").split("\\").filter(Boolean);
  const tail = parts[parts.length - 1];
  if (tail && /^ue_/i.test(tail)) return tail;
  if (engine.majorVersion > 0) {
    return `UE_${engine.majorVersion}.${engine.minorVersion}`;
  }
  return engine.id ? `UE_${engine.id}` : engine.name;
}

/** `UE 5.9`, for text on screen. */
export function engineTitle(engine: EngineInstallation): string {
  return getEngineFolderLabel(engine).replace("_", " ");
}

/** Without the `v` that older history entries carry. */
export function displayVersion(version: string): string {
  return version.trim().replace(/^v(?=\d)/i, "");
}
