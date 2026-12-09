import type { AppLanguage, ProfileAccentColor, ThemeMode } from "../../types/models";
import { normalizeThemeMode } from "../../utils/format";

export function applyRootAppearance(theme: ThemeMode, accent: ProfileAccentColor) {
  document.documentElement.setAttribute("data-theme", normalizeThemeMode(theme));
  document.documentElement.setAttribute("data-accent", accent);
}

export function formatDurationClock(totalSecs: number): string {
  const s = Math.max(0, Math.floor(totalSecs));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hrs > 0 ? `${String(hrs).padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function shortStageLabel(stage: string, lang: AppLanguage = "pt-BR"): string {
  const low = stage.toLowerCase();
  if (low.includes("git")) return "Git";
  if (low.includes("steam") || low.includes("upload")) return "Steam";
  if (low.includes("unreal") || low.includes("build") || low.includes("cook")) {
    return "build";
  }
  return low || (lang === "en" ? "run" : "execução");
}
