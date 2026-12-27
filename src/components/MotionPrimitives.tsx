import React from "react";
import { motion } from "motion/react";
import { useMotionTokens } from "./motion/MotionPreference";

export { PREMIUM_EASE } from "./motion/motionTokens";

export const MODAL_SPRING = {
  type: "spring" as const,
  stiffness: 440,
  damping: 32,
  mass: 0.78,
};

/**
 * Shared-layout highlight used by segmented controls and tab strips. Follows the
 * user's motion preference.
 */
export const ActiveIndicator: React.FC<{
  layoutId: string;
  className: string;
}> = ({ layoutId, className }) => {
  const { indicator } = useMotionTokens();
  return <motion.span layoutId={layoutId} transition={indicator} className={className} />;
};
