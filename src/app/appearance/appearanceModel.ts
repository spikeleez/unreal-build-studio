import type { ResolvedMotionLevel } from "../../components/motion/motionTokens";
import type { AppearanceSettings, LayoutDensity, MotionLevel, TextSize } from "../../types/models";

export const TEXT_SCALE_CSS_VARIABLE = "--ui-text-scale";
export const FONT_FAMILY_CSS_VARIABLE = "--ui-font-family";
export const DEFAULT_FONT_FAMILY = "Inter";

export const DEFAULT_UI_SCALE_PERCENT = 100;
export const UI_SCALE_STEPS: readonly number[] = [75, 80, 90, 100, 110, 125, 150];
export const MIN_UI_SCALE_PERCENT = UI_SCALE_STEPS[0];
export const MAX_UI_SCALE_PERCENT = UI_SCALE_STEPS[UI_SCALE_STEPS.length - 1];

export const TEXT_SIZE_SCALE: Record<TextSize, number> = {
  small: 0.92,
  default: 1,
  large: 1.08,
  extra_large: 1.16,
};

export const TEXT_SIZE_ORDER: readonly TextSize[] = ["small", "default", "large", "extra_large"];

export const MOTION_LEVEL_ORDER: readonly MotionLevel[] = [
  "off",
  "subtle",
  "standard",
  "system",
];

export const LAYOUT_DENSITY_ORDER: readonly LayoutDensity[] = [
  "compact",
  "elegant",
  "spacious",
];

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  uiScalePercent: DEFAULT_UI_SCALE_PERCENT,
  textSize: "large",
  motionLevel: "standard",
  layoutDensity: "compact",
  fontFamily: DEFAULT_FONT_FAMILY,
};

export function normalizeFontFamily(raw: unknown): string {
  if (typeof raw !== "string") return DEFAULT_FONT_FAMILY;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : DEFAULT_FONT_FAMILY;
}

export function buildFontFamilyStack(fontFamily: string): string {
  const clean = normalizeFontFamily(fontFamily).replace(/["\\]/g, "");
  if (clean.toLowerCase() === "inter") {
    return `"Inter", "Segoe UI Variable", "Segoe UI", system-ui, -apple-system, sans-serif`;
  }
  return `"${clean}", "Inter", "Segoe UI Variable", "Segoe UI", system-ui, -apple-system, sans-serif`;
}

export type UiScaleDirection = "in" | "out";

export function clampUiScalePercent(percent: number): number {
  if (!Number.isFinite(percent)) return DEFAULT_UI_SCALE_PERCENT;
  return Math.min(MAX_UI_SCALE_PERCENT, Math.max(MIN_UI_SCALE_PERCENT, Math.round(percent)));
}

export function stepUiScalePercent(current: number, direction: UiScaleDirection): number {
  const value = clampUiScalePercent(current);
  if (direction === "in") {
    return UI_SCALE_STEPS.find((step) => step > value) ?? MAX_UI_SCALE_PERCENT;
  }
  for (let i = UI_SCALE_STEPS.length - 1; i >= 0; i -= 1) {
    if (UI_SCALE_STEPS[i] < value) return UI_SCALE_STEPS[i];
  }
  return MIN_UI_SCALE_PERCENT;
}

function isTextSize(value: unknown): value is TextSize {
  return typeof value === "string" && (TEXT_SIZE_ORDER as readonly string[]).includes(value);
}

function isMotionLevel(value: unknown): value is MotionLevel {
  return typeof value === "string" && (MOTION_LEVEL_ORDER as readonly string[]).includes(value);
}

function isLayoutDensity(value: unknown): value is LayoutDensity {
  return typeof value === "string" && (LAYOUT_DENSITY_ORDER as readonly string[]).includes(value);
}

export function normalizeAppearance(raw: Partial<AppearanceSettings> | null | undefined): AppearanceSettings {
  return {
    uiScalePercent: clampUiScalePercent(raw?.uiScalePercent ?? DEFAULT_UI_SCALE_PERCENT),
    textSize: isTextSize(raw?.textSize) ? raw.textSize : DEFAULT_APPEARANCE.textSize,
    motionLevel: isMotionLevel(raw?.motionLevel) ? raw.motionLevel : DEFAULT_APPEARANCE.motionLevel,
    layoutDensity: isLayoutDensity(raw?.layoutDensity)
      ? raw.layoutDensity
      : DEFAULT_APPEARANCE.layoutDensity,
    fontFamily: normalizeFontFamily(raw?.fontFamily),
  };
}

export function resolveMotionLevel(level: MotionLevel, systemPrefersReduced: boolean): ResolvedMotionLevel {
  if (level === "system") return systemPrefersReduced ? "subtle" : "standard";
  return level === "expressive" ? "standard" : level;
}
