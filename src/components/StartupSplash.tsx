import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { PREMIUM_EASE } from "./motion/motionTokens";
import windowIconUrl from "../assets/window-icon.png";

export const StartupSplash: React.FC<{
  progress: number;
  stageLabel: string;
}> = ({ progress, stageLabel }) => {
  const clamped = Math.max(8, Math.min(100, progress));

  return (
    <div className="flex-1 min-h-0 flex items-center justify-center p-[24px] select-none">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.16, ease: PREMIUM_EASE }}
        className="w-full max-w-[400px] rounded-[20px] border border-[var(--divider)] bg-[var(--surface-popover)] shadow-[var(--shadow-popover)] px-[28px] py-[28px] flex flex-col items-center text-center gap-[18px]"
      >
        <div className="w-[58px] h-[58px] rounded-[16px] border border-[var(--divider)] bg-[var(--fill-primary)] flex items-center justify-center shadow-sm">
          <img
            src={windowIconUrl}
            alt="Unreal Build Studio"
            className="w-[34px] h-[34px] object-contain"
            draggable={false}
          />
        </div>
        {/* Brand & Animated Phase Text */}
        <div className="flex flex-col gap-[6px] min-h-[44px] justify-center">
          <h1 className="text-[17px] leading-[22px] font-bold tracking-[-0.01em] text-[var(--label-primary)] m-0">
            Unreal Build Studio
          </h1>
          <div className="h-[18px] relative flex items-center justify-center overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.p
                key={stageLabel}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: PREMIUM_EASE }}
                className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0"
              >
                {stageLabel}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>
        {/* Progress Bar */}
        <div className="h-[5px] w-full rounded-full bg-[var(--fill-tertiary)] border border-[var(--divider)]/60 overflow-hidden">
          <div
            className="h-full rounded-full forge-progress-fill transition-[width] duration-300 ease-out"
            style={{ width: `${clamped}%` }}
          />
        </div>
      </motion.div>
    </div>
  );
};
