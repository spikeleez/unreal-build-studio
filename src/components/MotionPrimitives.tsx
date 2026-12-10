import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useMotionTokens } from "./motion/MotionPreference";

export { PREMIUM_EASE } from "./motion/motionTokens";

export const MODAL_SPRING = {
  type: "spring" as const,
  stiffness: 440,
  damping: 32,
  mass: 0.78,
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Checks whether a nested scrollable container between event target and root
 * can still consume scroll in deltaY's direction.
 */
function canAncestorConsumeScroll(
  target: HTMLElement | null,
  root: HTMLElement,
  deltaY: number
): boolean {
  let node = target;
  while (node && node !== root) {
    if (node.scrollHeight > node.clientHeight + 2) {
      const style = window.getComputedStyle(node);
      if (style.overflowY === "auto" || style.overflowY === "scroll") {
        const atTop = node.scrollTop <= 0.5;
        const atBottom =
          node.scrollTop + node.clientHeight >= node.scrollHeight - 1;
        if ((deltaY < 0 && !atTop) || (deltaY > 0 && !atBottom)) {
          return true;
        }
      }
    }
    node = node.parentElement;
  }
  return false;
}

export interface ElasticScrollAreaProps {
  children: React.ReactNode;
  wrapperClassName?: string;
  className?: string;
  contentClassName?: string;
  maxBounce?: number;
  resistance?: number;
  topFade?: boolean;
  onScrollStateChange?: (isScrolled: boolean) => void;
}

/**
 * Scrollable container with smooth wheel inertia and macOS-like elastic
 * rubber-band overscroll at top and bottom bounds.
 */
export const ElasticScrollArea = React.forwardRef<
  HTMLDivElement,
  ElasticScrollAreaProps
>(
  (
    {
      children,
      wrapperClassName = "flex-1 min-h-0",
      className = "px-[40px] pb-[28px]",
      contentClassName = "flex flex-col gap-[16px]",
      maxBounce = 34,
      resistance = 135,
      topFade = true,
      onScrollStateChange,
    },
    forwardedRef
  ) => {
    const internalScrollRef = useRef<HTMLDivElement | null>(null);
    const rubberRef = useRef<HTMLDivElement | null>(null);
    const [scrolled, setScrolled] = useState(false);
    const scrolledRef = useRef(false);
    const { elasticScroll } = useMotionTokens();

    const setScrollNode = (node: HTMLDivElement | null) => {
      internalScrollRef.current = node;
      if (typeof forwardedRef === "function") {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    };

    useEffect(() => {
      const el = internalScrollRef.current;
      const rubber = rubberRef.current;
      if (!el || !rubber) return;

      const state = {
        targetTop: el.scrollTop,
        currentTop: el.scrollTop,
        rawBounce: 0,
        bouncePos: 0,
        bounceVel: 0,
        lastWheelAt: 0,
        lastTickAt: 0,
        rafId: 0,
      };

      const step = (now: number) => {
        const dt = state.lastTickAt
          ? Math.min(0.05, Math.max(0.001, (now - state.lastTickAt) / 1000))
          : 1 / 60;
        state.lastTickAt = now;

        const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
        state.targetTop = clamp(state.targetTop, 0, maxScroll);

        // Exponential smoothing on wheel target -> frame-rate independent inertia
        const diff = state.targetTop - state.currentTop;
        if (Math.abs(diff) > 0.35) {
          const alpha = 1 - Math.exp(-17 * dt);
          state.currentTop += diff * alpha;
          el.scrollTop = state.currentTop;
        } else if (Math.abs(diff) > 0) {
          state.currentTop = state.targetTop;
          el.scrollTop = state.targetTop;
        }

        // Pull overshoot impulse back to 0 once wheel stops arriving
        if (now - state.lastWheelAt > 65) {
          state.rawBounce *= Math.exp(-15 * dt);
          if (Math.abs(state.rawBounce) < 0.15) state.rawBounce = 0;
        }

        const effectiveMax = maxScroll > 0 ? maxBounce : Math.min(maxBounce, 18);
        const targetBounce =
          Math.sign(state.rawBounce) *
          effectiveMax *
          (1 - Math.exp(-Math.abs(state.rawBounce) / resistance));

        const springForce = (targetBounce - state.bouncePos) * 280;
        const dampingForce = -state.bounceVel * 26.5;
        state.bounceVel += (springForce + dampingForce) * dt;
        state.bouncePos += state.bounceVel * dt;

        if (Math.abs(state.bouncePos) > 0.08 || Math.abs(state.rawBounce) > 0.2) {
          rubber.style.transform = `translate3d(0, ${state.bouncePos.toFixed(2)}px, 0)`;
        } else if (rubber.style.transform) {
          rubber.style.transform = "";
          state.bouncePos = 0;
          state.bounceVel = 0;
        }

        const stillScrolling = Math.abs(state.targetTop - state.currentTop) > 0.35;
        const stillBouncing =
          Math.abs(state.rawBounce) > 0.2 ||
          Math.abs(state.bouncePos) > 0.08 ||
          Math.abs(state.bounceVel) > 0.6;

        if (stillScrolling || stillBouncing) {
          state.rafId = window.requestAnimationFrame(step);
        } else {
          state.rafId = 0;
          state.lastTickAt = 0;
          if (rubber.style.transform) rubber.style.transform = "";
        }
      };

      const ensureLoop = () => {
        if (!state.rafId) {
          state.lastTickAt = performance.now();
          state.rafId = window.requestAnimationFrame(step);
        }
      };

      const onWheel = (e: WheelEvent) => {
        if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) < 0.01) return;
        if (!elasticScroll) return;
        if (canAncestorConsumeScroll(e.target as HTMLElement | null, el, e.deltaY)) {
          return;
        }

        e.preventDefault();

        let dy = e.deltaY;
        if (e.deltaMode === 1) dy *= 38;
        else if (e.deltaMode === 2) dy *= el.clientHeight * 0.85;

        const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
        state.lastWheelAt = performance.now();

        if (!state.rafId && Math.abs(el.scrollTop - state.currentTop) > 2) {
          state.currentTop = el.scrollTop;
          state.targetTop = el.scrollTop;
        }

        const nextTarget = state.targetTop + dy;
        if (nextTarget < 0) {
          const overflow = state.targetTop <= 0 ? dy : nextTarget;
          state.targetTop = 0;
          state.rawBounce = clamp(state.rawBounce - overflow * 0.48, -180, 180);
        } else if (nextTarget > maxScroll) {
          const overflow = state.targetTop >= maxScroll ? dy : nextTarget - maxScroll;
          state.targetTop = maxScroll;
          state.rawBounce = clamp(state.rawBounce - overflow * 0.48, -180, 180);
        } else {
          state.rawBounce = 0;
          state.targetTop = nextTarget;
        }

        ensureLoop();
      };

      const onScroll = () => {
        const nextScrolled = el.scrollTop > 4;
        if (scrolledRef.current !== nextScrolled) {
          scrolledRef.current = nextScrolled;
          setScrolled(nextScrolled);
          onScrollStateChange?.(nextScrolled);
        }

        // Sync if external interaction (scrollbar drag, PgUp/PgDn, programmatic scroll) occurred
        if (Math.abs(el.scrollTop - state.currentTop) > 2.5) {
          state.currentTop = el.scrollTop;
          state.targetTop = el.scrollTop;
        }
      };

      el.addEventListener("wheel", onWheel, { passive: false });
      el.addEventListener("scroll", onScroll, { passive: true });
      return () => {
        el.removeEventListener("wheel", onWheel);
        el.removeEventListener("scroll", onScroll);
        if (state.rafId) window.cancelAnimationFrame(state.rafId);
        rubber.style.transform = "";
      };
    }, [maxBounce, resistance, onScrollStateChange, elasticScroll]);

    return (
      <div className={`relative flex flex-col min-h-0 ${wrapperClassName}`}>
        {topFade && (
          <div
            aria-hidden
            className={`pointer-events-none absolute top-0 left-0 right-[8px] h-[14px] z-10 transition-opacity duration-200 ${
              scrolled ? "opacity-100" : "opacity-0"
            }`}
            style={{
              background:
                "linear-gradient(to bottom, var(--window-background), transparent)",
            }}
          />
        )}
        <div
          ref={setScrollNode}
          className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${className}`}
        >
          <div ref={rubberRef} className={contentClassName}>
            {children}
          </div>
        </div>
      </div>
    );
  }
);
ElasticScrollArea.displayName = "ElasticScrollArea";

/**
 * Smooth screen/tab content wrapper with crisp directional slide + fade.
 */
export const AnimatedTabContent: React.FC<{
  tabKey: string;
  direction?: number;
  axis?: "x" | "y";
  children: React.ReactNode;
  className?: string;
}> = ({ tabKey, direction = 1, axis = "y", children, className = "" }) => {
  const tokens = useMotionTokens();
  const preset = axis === "x" ? tokens.tabContent : tokens.screen;
  return (
    <motion.div
      key={tabKey}
      custom={direction}
      variants={preset.variants}
      initial="enter"
      animate="center"
      exit="exit"
      transition={preset.transition}
      className={className}
    >
      {children}
    </motion.div>
  );
};

/**
 * Overlapping horizontal crossfade between keyed contents: the outgoing and incoming views
 * share the same box, so the area never goes blank mid-transition. The container must
 * provide a positioned, sized box.
 */
export const SlideCrossfade: React.FC<{
  contentKey: string;
  direction: number;
  children: React.ReactNode;
  className?: string;
}> = ({ contentKey, direction, children, className = "" }) => (
  <AnimatePresence initial={false} custom={direction}>
    <AnimatedTabContent
      key={contentKey}
      tabKey={contentKey}
      direction={direction}
      axis="x"
      className={`absolute inset-0 ${className}`}
    >
      {children}
    </AnimatedTabContent>
  </AnimatePresence>
);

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

/**
 * Scrolls only the given container, unlike Element.scrollIntoView which also
 * scrolls every overflow-hidden ancestor and shifts the whole window layout.
 */
export function scrollChildIntoContainer(
  container: HTMLElement | null,
  child: HTMLElement | null,
  behavior: ScrollBehavior = "smooth"
): void {
  if (!container || !child) return;
  const top =
    child.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
  container.scrollTo({ top: Math.max(0, top), behavior });
}
