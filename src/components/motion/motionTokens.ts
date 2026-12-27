import type { TargetAndTransition, Transition, Variants } from "motion/react";

export type ResolvedMotionLevel = "off" | "subtle" | "standard" | "expressive";

export const PREMIUM_EASE = [0.22, 1, 0.36, 1] as const;

export interface PresenceMotion {
  initial: TargetAndTransition;
  animate: TargetAndTransition;
  exit: TargetAndTransition;
  transition: Transition;
}

export interface VariantMotion {
  variants: Variants;
  transition: Transition;
}

export interface MotionTokens {
  level: ResolvedMotionLevel;
  reducedMotion: "always" | "never";
  backdrop: PresenceMotion;
  dialog: PresenceMotion;
  popover: PresenceMotion;
  toast: PresenceMotion;
  indicator: Transition;
  /** Height of sections that open in place. */
  disclosure: Transition;
  /** Rows that swap in place, such as the run bar and the live panel of a card. */
  swap: PresenceMotion;
  /** Panel docked to the right edge. */
  panel: PresenceMotion;
  press: VariantMotion;
  themeReveal: boolean;
}

interface SpringSpec {
  stiffness: number;
  damping: number;
  mass: number;
}

interface MotionProfileSpec {
  distance: number;
  scaleDelta: number;
  moveDuration: number;
  fadeDuration: number;
  dialogSpring: SpringSpec;
  popoverSpring: SpringSpec;
  indicatorSpring: SpringSpec;
  pressSpring: SpringSpec;
  themeReveal: boolean;
}

const INSTANT: Transition = { duration: 0 };

const PROFILE_SPECS: Record<Exclude<ResolvedMotionLevel, "off">, MotionProfileSpec> = {
  subtle: {
    distance: 0,
    scaleDelta: 0,
    moveDuration: 0.14,
    fadeDuration: 0.12,
    dialogSpring: { stiffness: 620, damping: 52, mass: 0.7 },
    popoverSpring: { stiffness: 640, damping: 52, mass: 0.6 },
    indicatorSpring: { stiffness: 700, damping: 60, mass: 0.6 },
    pressSpring: { stiffness: 700, damping: 50, mass: 0.5 },
    themeReveal: false,
  },
  standard: {
    distance: 1,
    scaleDelta: 1,
    moveDuration: 0.19,
    fadeDuration: 0.18,
    dialogSpring: { stiffness: 440, damping: 32, mass: 0.78 },
    popoverSpring: { stiffness: 500, damping: 34, mass: 0.65 },
    indicatorSpring: { stiffness: 520, damping: 38, mass: 0.72 },
    pressSpring: { stiffness: 560, damping: 30, mass: 0.5 },
    themeReveal: true,
  },
  expressive: {
    distance: 1.9,
    scaleDelta: 1.8,
    moveDuration: 0.28,
    fadeDuration: 0.22,
    dialogSpring: { stiffness: 360, damping: 22, mass: 0.85 },
    popoverSpring: { stiffness: 420, damping: 24, mass: 0.7 },
    indicatorSpring: { stiffness: 420, damping: 26, mass: 0.8 },
    pressSpring: { stiffness: 480, damping: 22, mass: 0.55 },
    themeReveal: true,
  },
};

function spring(spec: SpringSpec): Transition {
  return { type: "spring", ...spec };
}

function fade(duration: number): Transition {
  return { duration, ease: PREMIUM_EASE };
}

function presence(
  offset: { x?: number; y?: number },
  exitOffset: { x?: number; y?: number },
  scaleFrom: number,
  transition: Transition
): PresenceMotion {
  return {
    initial: { opacity: 0, ...offset, scale: scaleFrom },
    animate: { opacity: 1, x: 0, y: 0, scale: 1 },
    exit: { opacity: 0, ...exitOffset, scale: scaleFrom },
    transition,
  };
}

function pressVariants(scaleDelta: number): Variants {
  return {
    rest: { scale: 1 },
    hover: { scale: 1 + 0.08 * scaleDelta },
    tap: { scale: 1 - 0.06 * scaleDelta },
  };
}

function createOffTokens(): MotionTokens {
  const still = presence({}, {}, 1, INSTANT);
  return {
    level: "off",
    reducedMotion: "always",
    backdrop: still,
    dialog: still,
    popover: still,
    toast: still,
    indicator: INSTANT,
    disclosure: INSTANT,
    swap: still,
    panel: still,
    press: { variants: pressVariants(0), transition: INSTANT },
    themeReveal: false,
  };
}

function createAnimatedTokens(level: Exclude<ResolvedMotionLevel, "off">): MotionTokens {
  const spec = PROFILE_SPECS[level];
  const d = spec.distance;
  const s = spec.scaleDelta;
  return {
    level,
    reducedMotion: "never",
    backdrop: presence({}, {}, 1, fade(spec.fadeDuration)),
    dialog: presence({ y: 10 * d }, { y: 6 * d }, 1 - 0.04 * s, spring(spec.dialogSpring)),
    popover: presence({ y: -6 * d }, { y: -6 * d }, 1 - 0.04 * s, spring(spec.popoverSpring)),
    toast: presence({ y: 14 * d }, { y: 10 * d }, 1 - 0.03 * s, spring(spec.dialogSpring)),
    indicator: spring(spec.indicatorSpring),
    disclosure: fade(spec.moveDuration * 1.2),
    swap: presence({ y: 5 * d }, { y: -4 * d }, 1, fade(spec.fadeDuration)),
    panel: presence({ x: 28 * d }, { x: 20 * d }, 1, fade(spec.moveDuration * 1.25)),
    press: { variants: pressVariants(s), transition: spring(spec.pressSpring) },
    themeReveal: spec.themeReveal,
  };
}

export function createMotionTokens(level: ResolvedMotionLevel): MotionTokens {
  return level === "off" ? createOffTokens() : createAnimatedTokens(level);
}
