import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { PREMIUM_EASE } from "./MotionPrimitives";
import windowIconUrl from "../assets/window-icon.png";

export const StartupSplash: React.FC<{
  progress: number;
  stageLabel: string;
  countsLabel?: string;
}> = ({ progress, stageLabel, countsLabel }) => {
  const clamped = Math.max(8, Math.min(100, progress));

  return (
    <div className="flex-1 min-h-0 flex items-center justify-center p-[24px] select-none">
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: PREMIUM_EASE }}
        className="w-full max-w-[400px] rounded-[20px] border border-[var(--divider)] bg-[var(--glass-bg)] shadow-[var(--shadow-popover)] px-[28px] py-[28px] flex flex-col items-center text-center gap-[18px]"
        style={{ backdropFilter: "blur(12px)" }}
      >
        {/* Pulsing Brand Mark */}
        <div className="relative flex items-center justify-center">
          <motion.span
            aria-hidden="true"
            animate={{ scale: [1, 1.16, 1], opacity: [0.35, 0.08, 0.35] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
            className="absolute w-[74px] h-[74px] rounded-[22px] border border-[var(--profile-ink)]/40"
          />
          <div className="w-[58px] h-[58px] rounded-[16px] border border-[var(--divider)] bg-[var(--fill-primary)] flex items-center justify-center shadow-sm">
            <img
              src={windowIconUrl}
              alt="Unreal Build Studio"
              className="w-[34px] h-[34px] object-contain"
              draggable={false}
            />
          </div>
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
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.16, ease: PREMIUM_EASE }}
                className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0"
              >
                {stageLabel}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full flex flex-col gap-[8px]">
          <div className="h-[5px] w-full rounded-full bg-[var(--fill-tertiary)] border border-[var(--divider)]/60 overflow-hidden">
            <div
              className="h-full rounded-full forge-progress-gradient transition-[width] duration-300 ease-out"
              style={{ width: `${clamped}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10.5px] font-mono text-[var(--label-secondary)]">
            <span className="truncate">{countsLabel || " "}</span>
            <span>{Math.round(clamped)}%</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
