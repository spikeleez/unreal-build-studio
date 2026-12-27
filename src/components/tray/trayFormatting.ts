import type { ProfileAccentColor, ThemeMode } from "../../types/models";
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
