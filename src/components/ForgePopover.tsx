import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { useLatestRef } from "../hooks/useLatestRef";
import { useMotionTokens } from "./motion/MotionPreference";

export type ForgePopoverAlign = "start" | "end";

export interface ForgePopoverProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  children: React.ReactNode;
  align?: ForgePopoverAlign;
  /** Fixed width in px, or "anchor" to match the trigger width. */
  width?: number | "anchor";
  minWidth?: number;
  offset?: number;
  className?: string;
  role?: string;
  id?: string;
  ariaMultiselectable?: boolean;
}

interface PopoverPlacement {
  top: number;
  left: number;
  width: number | undefined;
  maxHeight: number;
  placeAbove: boolean;
}

const VIEWPORT_MARGIN = 12;
const MIN_USABLE_HEIGHT = 160;

function computePlacement(
  anchor: DOMRect,
  contentHeight: number,
  requestedWidth: number | undefined,
  align: ForgePopoverAlign,
  offset: number
): PopoverPlacement {
  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;
  const width = requestedWidth
    ? Math.min(requestedWidth, viewportW - VIEWPORT_MARGIN * 2)
    : undefined;

  const spaceBelow = viewportH - anchor.bottom - offset - VIEWPORT_MARGIN;
  const spaceAbove = anchor.top - offset - VIEWPORT_MARGIN;
  const placeAbove =
    contentHeight > spaceBelow && spaceAbove > spaceBelow && spaceBelow < Math.max(contentHeight, MIN_USABLE_HEIGHT);
  const available = Math.max(MIN_USABLE_HEIGHT, placeAbove ? spaceAbove : spaceBelow);
  const renderedHeight = Math.min(contentHeight, available);

  const top = placeAbove ? anchor.top - offset - renderedHeight : anchor.bottom + offset;

  const effectiveWidth = width ?? anchor.width;
  let left = align === "end" ? anchor.right - effectiveWidth : anchor.left;
  left = Math.min(left, viewportW - VIEWPORT_MARGIN - effectiveWidth);
  left = Math.max(VIEWPORT_MARGIN, left);

  return { top, left, width, maxHeight: available, placeAbove };
}

/**
 * Anchored floating panel rendered in a portal, so it is never clipped by a scrolling
 * ancestor. Flips above the trigger when there is no room below, clamps to the viewport
 * and closes on outside press or Escape.
 */
export const ForgePopover: React.FC<ForgePopoverProps> = ({
  open,
  anchorRef,
  onClose,
  children,
  align = "start",
  width,
  minWidth,
  offset = 6,
  className = "",
  role,
  id,
  ariaMultiselectable,
}) => {
  const motionTokens = useMotionTokens();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useLatestRef(onClose);
  const [placement, setPlacement] = useState<PopoverPlacement | null>(null);

  const updatePlacement = useCallback(() => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    const rect = anchor.getBoundingClientRect();
    const requestedWidth = width === "anchor" ? rect.width : width;
    const next = computePlacement(rect, panel.scrollHeight, requestedWidth, align, offset);
    setPlacement((prev) =>
      prev &&
      prev.top === next.top &&
      prev.left === next.left &&
      prev.width === next.width &&
      prev.maxHeight === next.maxHeight
        ? prev
        : next
    );
  }, [align, anchorRef, offset, width]);

  useLayoutEffect(() => {
    if (!open) {
      setPlacement(null);
      return;
    }
    updatePlacement();
    const panel = panelRef.current;
    const resizeObserver = new ResizeObserver(() => updatePlacement());
    if (panel) resizeObserver.observe(panel);
    if (anchorRef.current) resizeObserver.observe(anchorRef.current);
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [anchorRef, open, updatePlacement]);

  useLayoutEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onCloseRef.current();
    };
    // Capture phase so Escape closes only the popover and not the dialog hosting it.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onCloseRef.current();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [anchorRef, onCloseRef, open]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panelRef}
          id={id}
          role={role}
          aria-multiselectable={ariaMultiselectable}
          {...motionTokens.popover}
          className={`fixed z-[60] overflow-y-auto overscroll-contain rounded-[13px] border border-[var(--glass-border)] bg-[var(--glass-bg)] shadow-[var(--shadow-popover)] ${className}`}
          style={{
            top: placement?.top ?? -9999,
            left: placement?.left ?? -9999,
            width: placement?.width,
            minWidth,
            maxHeight: placement?.maxHeight,
            visibility: placement ? "visible" : "hidden",
            transformOrigin: placement?.placeAbove ? "bottom center" : "top center",
            backdropFilter: "blur(10px)",
          }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
