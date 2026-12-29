import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { useMotionTokens } from "../../components/motion/MotionPreference";
import { useAppControllerContext } from "../AppControllerContext";

export const AppNotificationStack: React.FC = () => {
  const { toast } = useAppControllerContext();
  const motionTokens = useMotionTokens();

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-[22px] z-[70] px-[24px] flex justify-center pointer-events-none"
    >
      <AnimatePresence initial={false} mode="popLayout">
        {toast && (
          <motion.div
            key={toast}
            {...motionTokens.toast}
            className="max-w-[520px] rounded-[12px] border border-[var(--popover-border)] bg-[var(--surface-popover)] px-[16px] py-[10px] text-[12.5px] leading-[17px] text-[var(--label-primary)] shadow-[var(--shadow-popover)] break-words [overflow-wrap:anywhere]"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
