import React, { useEffect, useLayoutEffect, useRef } from "react";
import { AnimatePresence, animate, usePresence } from "motion/react";
import { useLatestRef } from "../../hooks/useLatestRef";
import { useMotionTokens } from "./MotionPreference";

const COLLAPSING_ATTRIBUTE = "data-collapsing";

/** True while something inside the element is opening or closing frame by frame. */
export function isCollapsingInside(element: Element): boolean {
  return element.querySelector(`[${COLLAPSING_ATTRIBUTE}]`) !== null;
}

interface ForgeCollapseProps {
  open: boolean;
  id?: string;
  /** Runs on every frame while it opens, after the new height is applied. */
  onOpening?: () => void;
  children: React.ReactNode;
}

const CollapseBody: React.FC<Omit<ForgeCollapseProps, "open"> & { animateIn: boolean }> = ({
  id,
  animateIn,
  onOpening,
  children,
}) => {
  const { resize } = useMotionTokens();
  const [isPresent, safeToRemove] = usePresence();
  const ref = useRef<HTMLDivElement>(null);
  const heightRef = useRef(animateIn ? 0 : null);
  const latest = useLatestRef({ resize, onOpening, safeToRemove });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || (isPresent && heightRef.current === null)) return;

    const full = element.scrollHeight;
    const from = heightRef.current ?? full;
    const to = isPresent ? full : 0;
    const apply = (height: number) => {
      heightRef.current = height;
      element.style.height = `${height}px`;
      element.style.opacity = String(full > 0 ? height / full : 1);
    };

    element.setAttribute(COLLAPSING_ATTRIBUTE, "");
    apply(from);
    const controls = animate(from, to, {
      ...latest.current.resize(Math.abs(to - from)),
      onUpdate: (height) => {
        apply(height);
        if (isPresent) latest.current.onOpening?.();
      },
      onComplete: () => {
        element.removeAttribute(COLLAPSING_ATTRIBUTE);
        if (!isPresent) {
          latest.current.safeToRemove?.();
          return;
        }
        heightRef.current = null;
        element.style.height = "";
        element.style.opacity = "";
        latest.current.onOpening?.();
      },
    });
    return () => controls.stop();
  }, [isPresent, latest]);

  return (
    <div ref={ref} id={id} className="overflow-clip">
      {children}
    </div>
  );
};

/** Opens and closes a block in place. Taller blocks take a little longer, so none of them jumps. */
export const ForgeCollapse: React.FC<ForgeCollapseProps> = ({ open, ...body }) => {
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
  }, []);

  return (
    <AnimatePresence initial={false}>
      {open && <CollapseBody key="body" {...body} animateIn={mountedRef.current} />}
    </AnimatePresence>
  );
};
