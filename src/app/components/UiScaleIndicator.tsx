import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { useMotionTokens } from "../../components/motion/MotionPreference";
import { useI18n } from "../../i18n";
import {
  DEFAULT_UI_SCALE_PERCENT,
  MAX_UI_SCALE_PERCENT,
  MIN_UI_SCALE_PERCENT,
} from "../appearance/appearanceModel";
import type { AppearanceController } from "../appearance/useAppearance";

const STEP_BUTTON_CLASS =
  "h-[24px] w-[24px] rounded-[7px] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors disabled:opacity-35 disabled:cursor-default disabled:hover:bg-transparent";

export const UiScaleIndicator: React.FC<{ controller: AppearanceController }> = ({ controller }) => {
  const { t } = useI18n();
  const motionTokens = useMotionTokens();
  const { appearance, scaleIndicatorVisible, stepUiScale, resetUiScale, holdScaleIndicator } = controller;
  const percent = appearance.uiScalePercent;
  const isDefault = percent === DEFAULT_UI_SCALE_PERCENT;

  return (
    <AnimatePresence>
      {scaleIndicatorVisible && (
        <motion.div
          key="ui-scale-indicator"
          {...motionTokens.popover}
          role="status"
          aria-live="polite"
          onMouseEnter={() => holdScaleIndicator(true)}
          onMouseLeave={() => holdScaleIndicator(false)}
          className="fixed top-[52px] right-[16px] z-[60] flex items-center gap-[6px] rounded-[12px] border border-[var(--glass-border)] bg-[var(--glass-bg)] p-[5px] pl-[10px] shadow-[var(--shadow-popover)] no-select"
          style={{ backdropFilter: "blur(20px)", transformOrigin: "top right" }}
        >
          <span className="text-[11px] leading-[14px] text-[var(--label-secondary)]">
            {t("Escala", "Scale")}
          </span>
          <button
            type="button"
            className={STEP_BUTTON_CLASS}
            disabled={percent <= MIN_UI_SCALE_PERCENT}
            onClick={() => stepUiScale("out")}
            title={t("Diminuir (Ctrl -)", "Zoom out (Ctrl -)")}
          >
            <Minus className="w-[13px] h-[13px]" />
          </button>
          <span
            className="min-w-[44px] text-center font-mono-code text-[12px] leading-[15px] font-semibold text-[var(--label-primary)] tabular-nums"
          >
            {percent}%
          </span>
          <button
            type="button"
            className={STEP_BUTTON_CLASS}
            disabled={percent >= MAX_UI_SCALE_PERCENT}
            onClick={() => stepUiScale("in")}
            title={t("Aumentar (Ctrl +)", "Zoom in (Ctrl +)")}
          >
            <Plus className="w-[13px] h-[13px]" />
          </button>
          {isDefault ? (
            <span className="h-[24px] px-[8px] rounded-[7px] flex items-center text-[11px] leading-[14px] font-semibold forge-badge-accent">
              {t("Padrão", "Default")}
            </span>
          ) : (
            <button
              type="button"
              onClick={resetUiScale}
              title={t("Voltar para 100% (Ctrl 0)", "Back to 100% (Ctrl 0)")}
              className="h-[24px] px-[8px] rounded-[7px] flex items-center gap-[5px] text-[11px] leading-[14px] font-semibold text-[var(--profile-ink)] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors"
            >
              <RotateCcw className="w-[12px] h-[12px]" />
              {t("Redefinir", "Reset")}
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
