import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSystemPrefersReducedMotion } from "../../components/motion/MotionPreference";
import type { ResolvedMotionLevel } from "../../components/motion/motionTokens";
import { useLatestRef } from "../../hooks/useLatestRef";
import type { AppearanceSettings } from "../../types/models";
import type { SettingsState } from "../hooks/useSettingsState";
import { applyWebviewZoom } from "../services/uiZoom";
import {
  DEFAULT_FONT_FAMILY,
  DEFAULT_UI_SCALE_PERCENT,
  FONT_FAMILY_CSS_VARIABLE,
  TEXT_SCALE_CSS_VARIABLE,
  TEXT_SIZE_SCALE,
  buildFontFamilyStack,
  clampUiScalePercent,
  normalizeAppearance,
  resolveMotionLevel,
  stepUiScalePercent,
  type UiScaleDirection,
} from "./appearanceModel";

const PERSIST_DEBOUNCE_MS = 450;
const SCALE_INDICATOR_VISIBLE_MS = 2200;

export interface AppearanceController {
  appearance: AppearanceSettings;
  resolvedMotionLevel: ResolvedMotionLevel;
  scaleIndicatorVisible: boolean;
  updateAppearance: (patch: Partial<AppearanceSettings>) => void;
  stepUiScale: (direction: UiScaleDirection) => void;
  resetUiScale: () => void;
  holdScaleIndicator: (hold: boolean) => void;
}

export function useAppearance(
  settingsState: Pick<SettingsState, "settings" | "setSettings" | "persistSettings">
): AppearanceController {
  const { settings, setSettings, persistSettings } = settingsState;
  const appearance = useMemo(() => normalizeAppearance(settings?.appearance), [settings?.appearance]);
  const systemPrefersReduced = useSystemPrefersReducedMotion();
  const resolvedMotionLevel = resolveMotionLevel(appearance.motionLevel, systemPrefersReduced);

  const settingsRef = useLatestRef(settings);
  const appearanceRef = useLatestRef(appearance);
  const persistRef = useLatestRef(persistSettings);
  const persistTimerRef = useRef<number | null>(null);
  const indicatorTimerRef = useRef<number | null>(null);
  const indicatorHeldRef = useRef(false);
  const [scaleIndicatorVisible, setScaleIndicatorVisible] = useState(false);

  useEffect(() => {
    void applyWebviewZoom(appearance.uiScalePercent);
  }, [appearance.uiScalePercent]);

  useEffect(() => {
    document.documentElement.style.setProperty(
      TEXT_SCALE_CSS_VARIABLE,
      String(TEXT_SIZE_SCALE[appearance.textSize])
    );
  }, [appearance.textSize]);

  useEffect(() => {
    document.documentElement.setAttribute(
      "data-density",
      appearance.layoutDensity ?? "compact"
    );
  }, [appearance.layoutDensity]);

  useEffect(() => {
    document.documentElement.style.setProperty(
      FONT_FAMILY_CSS_VARIABLE,
      buildFontFamilyStack(appearance.fontFamily ?? DEFAULT_FONT_FAMILY)
    );
  }, [appearance.fontFamily]);

  useEffect(
    () => () => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
        const latest = settingsRef.current;
        if (latest) void persistRef.current(latest);
      }
      if (indicatorTimerRef.current !== null) window.clearTimeout(indicatorTimerRef.current);
    },
    [persistRef, settingsRef]
  );

  const scheduleIndicatorHide = useCallback(() => {
    if (indicatorTimerRef.current !== null) window.clearTimeout(indicatorTimerRef.current);
    indicatorTimerRef.current = window.setTimeout(() => {
      indicatorTimerRef.current = null;
      if (!indicatorHeldRef.current) {
        setScaleIndicatorVisible(false);
      }
    }, SCALE_INDICATOR_VISIBLE_MS);
  }, []);

  const updateAppearance = useCallback(
    (patch: Partial<AppearanceSettings>) => {
      const nextAppearance = normalizeAppearance({ ...appearanceRef.current, ...patch });
      appearanceRef.current = nextAppearance;
      setSettings((prev) => (prev ? { ...prev, appearance: nextAppearance } : prev));

      if (persistTimerRef.current !== null) window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = window.setTimeout(() => {
        persistTimerRef.current = null;
        const latest = settingsRef.current;
        if (latest) void persistRef.current(latest);
      }, PERSIST_DEBOUNCE_MS);
    },
    [appearanceRef, persistRef, setSettings, settingsRef]
  );

  const setUiScale = useCallback(
    (percent: number) => {
      const target = clampUiScalePercent(percent);
      if (target !== appearanceRef.current.uiScalePercent) {
        updateAppearance({ uiScalePercent: target });
      }
      setScaleIndicatorVisible(true);
      scheduleIndicatorHide();
    },
    [appearanceRef, scheduleIndicatorHide, updateAppearance]
  );

  const stepUiScale = useCallback(
    (direction: UiScaleDirection) => {
      setUiScale(stepUiScalePercent(appearanceRef.current.uiScalePercent, direction));
    },
    [appearanceRef, setUiScale]
  );

  const resetUiScale = useCallback(() => setUiScale(DEFAULT_UI_SCALE_PERCENT), [setUiScale]);

  const holdScaleIndicator = useCallback(
    (hold: boolean) => {
      indicatorHeldRef.current = hold;
      if (!hold) scheduleIndicatorHide();
    },
    [scheduleIndicatorHide]
  );

  return {
    appearance,
    resolvedMotionLevel,
    scaleIndicatorVisible,
    updateAppearance,
    stepUiScale,
    resetUiScale,
    holdScaleIndicator,
  };
}
