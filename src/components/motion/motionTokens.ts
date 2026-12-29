import type { TargetAndTransition, Transition } from "motion/react";

export type ResolvedMotionLevel = "off" | "subtle" | "standard";

export const PREMIUM_EASE = [0.22, 1, 0.36, 1] as const;

export interface PresenceMotion {
  initial: TargetAndTransition;
  animate: TargetAndTransition;
  exit: TargetAndTransition;
  transition: Transition;
}

export interface MotionTokens {
  level: ResolvedMotionLevel;
  reducedMotion: "always" | "never";
  backdrop: PresenceMotion;
  dialog: PresenceMotion;
  popover: PresenceMotion;
  toast: PresenceMotion;
  /** Height of sections that open in place. */
  disclosure: Transition;
  /** Change of height by that many pixels. The longer the way, the longer it takes. */
  resize: (distance: number) => Transition;
  /** Rows that swap in place, such as the run bar and the live panel of a card. */
  swap: PresenceMotion;
  /** Panel docked to the right edge. */
  panel: PresenceMotion;
}

interface MotionProfileSpec {
  /** Pixels a window travels while it fades. Nothing changes size. */
  distance: number;
  duration: number;
  /** Longest a change of height takes, however tall it is. */
  maxResizeDuration: number;
}

const RESIZE_EASE = [0.4, 0, 0.2, 1] as const;
const RESIZE_SECONDS_PER_PIXEL = 1 / 2500;

const INSTANT: Transition = { duration: 0 };

const PROFILE_SPECS: Record<Exclude<ResolvedMotionLevel, "off">, MotionProfileSpec> = {
  subtle: { distance: 0, duration: 0.12, maxResizeDuration: 0.24 },
  standard: { distance: 6, duration: 0.16, maxResizeDuration: 0.38 },
};

function presence(offset: { x?: number; y?: number }, transition: Transition): PresenceMotion {
  return {
    initial: { opacity: 0, ...offset },
    animate: { opacity: 1, x: 0, y: 0 },
    exit: { opacity: 0 },
    transition,
  };
}

function createOffTokens(): MotionTokens {
  const still = presence({}, INSTANT);
  return {
    level: "off",
    reducedMotion: "always",
    backdrop: still,
    dialog: still,
    popover: still,
    toast: still,
    disclosure: INSTANT,
    resize: () => INSTANT,
    swap: still,
    panel: still,
  };
}

function createAnimatedTokens(level: Exclude<ResolvedMotionLevel, "off">): MotionTokens {
  const { distance, duration, maxResizeDuration } = PROFILE_SPECS[level];
  const ease: Transition = { duration, ease: PREMIUM_EASE };
  const fade = presence({}, ease);
  return {
    level,
    reducedMotion: "never",
    backdrop: fade,
    dialog: presence({ y: distance }, ease),
    popover: fade,
    toast: fade,
    disclosure: ease,
    resize: (pixels) => ({
      duration: Math.min(maxResizeDuration, duration + pixels * RESIZE_SECONDS_PER_PIXEL),
      ease: RESIZE_EASE,
    }),
    swap: fade,
    panel: presence({ x: distance }, ease),
  };
}

export function createMotionTokens(level: ResolvedMotionLevel): MotionTokens {
  return level === "off" ? createOffTokens() : createAnimatedTokens(level);
}
