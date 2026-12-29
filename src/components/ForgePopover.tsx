import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { useEscapeLayer } from "../hooks/useEscapeLayer";
import { useLatestRef } from "../hooks/useLatestRef";
import { useProjectAccentProps } from "./ProjectAccent";
import { useMotionTokens } from "./motion/MotionPreference";

export type ForgePopoverAlign = "start" | "end";

export interface ForgePopoverProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  /** Element the panel lines up with, when the trigger is only a part of it. */
  alignRef?: React.RefObject<HTMLElement | null>;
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
const COMFORTABLE_HEIGHT = 320;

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
  const placeAbove = contentHeight > spaceBelow && spaceAbove > spaceBelow;
  const besideAnchor = placeAbove ? spaceAbove : spaceBelow;
  const coversAnchor = besideAnchor < Math.min(contentHeight, COMFORTABLE_HEIGHT);
  const available = coversAnchor ? viewportH - VIEWPORT_MARGIN * 2 : besideAnchor;
  const renderedHeight = Math.min(contentHeight, available);

  const preferredTop = placeAbove ? anchor.top - offset - renderedHeight : anchor.bottom + offset;
  const top = Math.max(
    VIEWPORT_MARGIN,
    Math.min(preferredTop, viewportH - VIEWPORT_MARGIN - renderedHeight)
  );

  const effectiveWidth = width ?? anchor.width;
  let left = align === "end" ? anchor.right - effectiveWidth : anchor.left;
  left = Math.min(left, viewportW - VIEWPORT_MARGIN - effectiveWidth);
  left = Math.max(VIEWPORT_MARGIN, left);

  return { top, left, width, maxHeight: available, placeAbove };
}

/**
 * Anchored floating panel rendered in a portal, so it is never clipped by a scrolling
 * ancestor. Flips above the trigger when there is no room below, covers the trigger when
 * there is no room on either side, clamps to the viewport
 * and closes on outside press or Escape.
 */
export const ForgePopover: React.FC<ForgePopoverProps> = ({
  open,
  anchorRef,
  alignRef = anchorRef,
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
  const accent = useProjectAccentProps();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useLatestRef(onClose);
  const [placement, setPlacement] = useState<PopoverPlacement | null>(null);

  const updatePlacement = useCallback(() => {
    const anchor = alignRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    const rect = anchor.getBoundingClientRect();
    const requestedWidth = width === "anchor" ? rect.width : width;
    const borders = panel.offsetHeight - panel.clientHeight;
    const contentHeight = panel.scrollHeight + borders;
    const next = computePlacement(rect, contentHeight, requestedWidth, align, offset);
    setPlacement((prev) =>
      prev &&
      prev.top === next.top &&
      prev.left === next.left &&
      prev.width === next.width &&
      prev.maxHeight === next.maxHeight
        ? prev
        : next
    );
  }, [align, alignRef, offset, width]);

  useLayoutEffect(() => {
    if (!open) {
      setPlacement(null);
      // Before a dialog opened from here looks for the element to give focus back to.
      if (panelRef.current?.contains(document.activeElement)) {
        anchorRef.current?.focus({ preventScroll: true });
      }
      return;
    }
    updatePlacement();
    const panel = panelRef.current;
    const resizeObserver = new ResizeObserver(() => updatePlacement());
    if (panel) resizeObserver.observe(panel);
    if (alignRef.current) resizeObserver.observe(alignRef.current);
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [alignRef, anchorRef, open, updatePlacement]);

  useLayoutEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onCloseRef.current();
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [anchorRef, onCloseRef, open]);

  useEscapeLayer(open, () => {
    onClose();
    anchorRef.current?.focus({ preventScroll: true });
  });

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
          className={`fixed z-[60] overflow-y-auto overscroll-contain rounded-[13px] border border-[var(--glass-border)] bg-[var(--glass-bg)] shadow-[var(--shadow-popover)] ${accent.className} ${className}`}
          style={{
            ...accent.style,
            top: placement?.top ?? -9999,
            left: placement?.left ?? -9999,
            width: placement?.width,
            minWidth,
            maxHeight: placement?.maxHeight,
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
