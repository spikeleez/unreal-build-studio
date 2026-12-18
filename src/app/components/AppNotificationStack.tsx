import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { useMotionTokens } from "../../components/motion/MotionPreference";
import { useWorkspace } from "../AppControllerContext";

export const AppNotificationStack: React.FC = () => {
  const { toast } = useWorkspace();
  const motionTokens = useMotionTokens();

  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          {...motionTokens.toast}
          className="fixed bottom-[88px] right-[28px] z-50 flex flex-col items-end gap-[8px] max-w-[380px]"
        >
          <AnimatePresence initial={false} mode="popLayout">
            <motion.div
              key={toast}
              {...motionTokens.toast}
              className="rounded-[10px] border border-[var(--glass-border)] bg-[var(--glass-bg)] px-[16px] py-[10px] text-[12px] text-[var(--label-primary)] shadow-[var(--shadow-popover)]"
            >
              {toast}
            </motion.div>
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
