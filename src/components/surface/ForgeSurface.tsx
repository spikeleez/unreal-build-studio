import React, { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { useI18n } from "../../i18n";
import { ForgeSwitchTrack } from "../ForgeUI";
import { useMotionTokens } from "../motion/MotionPreference";

export const SurfaceBody: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = "",
}) => (
  <div className={`px-[22px] pt-[4px] pb-[24px] flex flex-col gap-[22px] ${className}`}>
    {children}
  </div>
);

/** Stays at the bottom of the surface, for the few that only apply on a final click. */
export const SurfaceFooter: React.FC<{ note?: string; children: React.ReactNode }> = ({
  note,
  children,
}) => (
  <div className="sticky bottom-0 z-10 px-[22px] py-[12px] border-t border-[var(--divider)] forge-ambient-window flex items-center justify-end gap-[8px]">
    {note && (
      <span className="min-w-0 flex-1 text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
        {note}
      </span>
    )}
    {children}
  </div>
);

export const SurfaceSection: React.FC<{
  title?: string;
  hint?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, hint, action, children }) => (
  <section className="flex flex-col gap-[10px] min-w-0">
    {(title || action) && (
      <div className="flex items-center justify-between gap-[12px] min-h-[24px]">
        <div className="min-w-0 flex flex-col gap-[2px]">
          {title && (
            <h3 className="m-0 text-[13px] leading-[17px] font-semibold text-[var(--label-primary)]">
              {title}
            </h3>
          )}
          {hint && (
            <p className="m-0 text-[11.5px] leading-[15px] text-[var(--label-secondary)]">{hint}</p>
          )}
        </div>
        {action && <div className="shrink-0 flex items-center gap-[8px]">{action}</div>}
      </div>
    )}
    {children}
  </section>
);

/** Card that stacks `SurfaceRow`s with a divider between them. */
export const SurfaceRows: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--fill-tertiary)] divide-y divide-[var(--divider)]">
    {children}
  </div>
);

export const SurfaceRow: React.FC<{
  label: string;
  hint?: React.ReactNode;
  /** Puts the control under the label, for fields that need the whole width. */
  stacked?: boolean;
  children?: React.ReactNode;
}> = ({ label, hint, stacked = false, children }) => (
  <div
    className={`px-[14px] py-[11px] min-w-0 flex gap-x-[16px] gap-y-[8px] ${
      stacked ? "flex-col" : "flex-wrap items-center justify-between"
    }`}
  >
    <div className="min-w-[150px] flex-1 flex flex-col gap-[2px]">
      <span className="text-[12.5px] leading-[16px] font-medium text-[var(--label-primary)]">
        {label}
      </span>
      {hint && (
        <span className="text-[11.5px] leading-[15px] text-[var(--label-secondary)] break-words [overflow-wrap:anywhere]">
          {hint}
        </span>
      )}
    </div>
    {children && (
      <div
        className={`min-w-0 flex items-center gap-[8px] ${
          stacked ? "w-full" : "max-w-full justify-end"
        }`}
      >
        {children}
      </div>
    )}
  </div>
);

/** On/off option whose whole row is the switch. */
export const SurfaceToggleRow: React.FC<{
  label: string;
  hint?: React.ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}> = ({ label, hint, checked, onChange, disabled = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className="w-full px-[14px] py-[9px] min-h-[44px] min-w-0 flex items-center justify-between gap-[16px] text-left cursor-pointer first:rounded-t-[12px] last:rounded-b-[12px] hover:bg-[var(--fill-primary)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
  >
    <span className="min-w-0 flex-1 flex flex-col gap-[2px]">
      <span className="text-[12.5px] leading-[16px] font-medium text-[var(--label-primary)]">
        {label}
      </span>
      {hint && (
        <span className="text-[11.5px] leading-[15px] text-[var(--label-secondary)] break-words [overflow-wrap:anywhere]">
          {hint}
        </span>
      )}
    </span>
    <ForgeSwitchTrack checked={checked} />
  </button>
);

const DISCLOSURE_STORAGE_PREFIX = "ubs_surface_open_";

function readDisclosure(id: string, fallback: boolean): boolean {
  try {
    const stored = window.localStorage.getItem(DISCLOSURE_STORAGE_PREFIX + id);
    return stored === null ? fallback : stored === "1";
  } catch {
    return fallback;
  }
}

function writeDisclosure(id: string, open: boolean): void {
  try {
    window.localStorage.setItem(DISCLOSURE_STORAGE_PREFIX + id, open ? "1" : "0");
  } catch {
    // The state is a convenience, so a full or blocked storage only forgets it.
  }
}

export interface SurfaceDisclosureProps {
  /** Key that remembers whether it was left open. */
  id: string;
  title: string;
  /** Current state in a few words, readable while closed. */
  summary?: string;
  icon?: React.ReactNode;
  defaultOpen?: boolean;
  /** Opens it and scrolls to it, for a surface that was opened to show this part. */
  revealed?: boolean;
  /** The content is a stack of rows that reach the edges, like in `SurfaceRows`. */
  flush?: boolean;
  children: React.ReactNode;
}

export const SurfaceDisclosure: React.FC<SurfaceDisclosureProps> = ({
  id,
  title,
  summary,
  icon,
  defaultOpen = false,
  revealed = false,
  flush = false,
  children,
}) => {
  const motionTokens = useMotionTokens();
  const contentId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const openedByClickRef = useRef(false);
  const [open, setOpen] = useState(() => revealed || readDisclosure(id, defaultOpen));

  useEffect(() => {
    if (!revealed) return;
    setOpen(true);
    sectionRef.current?.scrollIntoView({ block: "start" });
  }, [revealed]);

  const revealContent = () => {
    if (!openedByClickRef.current) return;
    openedByClickRef.current = false;
    sectionRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  const toggle = () => {
    openedByClickRef.current = !open;
    writeDisclosure(id, !open);
    setOpen(!open);
  };

  return (
    <section
      ref={sectionRef}
      className="scroll-mt-[8px] rounded-[13px] border border-[var(--divider)] bg-[var(--fill-tertiary)] min-w-0"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={toggle}
        className={`w-full min-h-[44px] px-[14px] py-[8px] flex items-center gap-[10px] text-left cursor-pointer hover:bg-[var(--fill-primary)] transition-colors ${
          open ? "rounded-t-[12px]" : "rounded-[12px]"
        }`}
      >
        {icon && (
          <span className="shrink-0 flex items-center text-[var(--label-secondary)]">{icon}</span>
        )}
        <span className="min-w-0 max-w-[60%] truncate text-[13px] leading-[17px] font-semibold text-[var(--label-primary)]">
          {title}
        </span>
        <span className="min-w-0 flex-1 truncate text-right text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
          {!open && summary}
        </span>
        <ChevronRight
          className={`w-[14px] h-[14px] shrink-0 text-[var(--label-secondary)] transition-transform duration-200 ${
            open ? "rotate-90" : ""
          }`}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={contentId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={motionTokens.disclosure}
            onAnimationComplete={revealContent}
            className="overflow-hidden"
          >
            <div
              className={
                flush
                  ? "border-t border-[var(--divider)] divide-y divide-[var(--divider)]"
                  : "px-[14px] pt-[6px] pb-[16px] flex flex-col gap-[16px]"
              }
            >
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};

/** Options most projects never touch. Closed by default, once per surface. */
export const SurfaceAdvanced: React.FC<{
  id: string;
  title?: string;
  summary?: string;
  flush?: boolean;
  children: React.ReactNode;
}> = ({ id, title, summary, flush, children }) => {
  const { t } = useI18n();
  return (
    <SurfaceDisclosure
      id={`${id}_advanced`}
      title={title ?? t("Avançado", "Advanced")}
      summary={summary}
      flush={flush}
    >
      {children}
    </SurfaceDisclosure>
  );
};
