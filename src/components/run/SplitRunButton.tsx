import React, { useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";
import { ForgePopover } from "../ForgePopover";

const HALF_CLASS =
  "cursor-pointer transition-colors duration-150 hover:bg-[var(--fill-hover)] active:bg-[var(--fill-selected)] disabled:opacity-50 disabled:pointer-events-none";

/** Takes the focus when the menu opens or changes, so the keyboard continues inside it. */
export const FocusedView: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const viewRef = useRef<HTMLDivElement>(null);
  useEffect(() => viewRef.current?.focus({ preventScroll: true }), []);
  return (
    <div ref={viewRef} tabIndex={-1} className="outline-none">
      {children}
    </div>
  );
};

export interface SplitRunButtonProps {
  icon: React.ReactNode;
  label: string;
  detail?: string;
  title?: string;
  menuLabel: string;
  open: boolean;
  popoverWidth: number;
  disabled?: boolean;
  onRun: () => void;
  onOpenChange: (open: boolean) => void;
  /** Content of the popover that the arrow opens. */
  children: React.ReactNode;
}

/** The run button of a card: one click repeats the last choice, the arrow opens the others. */
export const SplitRunButton: React.FC<SplitRunButtonProps> = ({
  icon,
  label,
  detail,
  title,
  menuLabel,
  open,
  popoverWidth,
  disabled = false,
  onRun,
  onOpenChange,
  children,
}) => {
  const groupRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <div
        ref={groupRef}
        role="group"
        aria-label={label}
        className="self-start h-[32px] max-w-full min-w-0 inline-flex items-stretch rounded-[9px] bg-[var(--fill-primary)] text-[var(--label-primary)]"
      >
        <button
          type="button"
          title={title}
          disabled={disabled}
          onClick={onRun}
          className={`min-w-0 rounded-l-[9px] pl-[10px] pr-[9px] inline-flex items-center gap-[7px] text-[12.5px] leading-[16px] ${HALF_CLASS}`}
        >
          <span className="shrink-0 flex items-center">{icon}</span>
          <span className="shrink-0 max-w-[190px] truncate font-semibold">{label}</span>
          {detail && (
            <span className="min-w-0 truncate text-[12px] text-[var(--label-secondary)]">
              {detail}
            </span>
          )}
        </button>
        <span aria-hidden="true" className="my-[8px] w-px shrink-0 bg-current opacity-20" />
        <button
          ref={arrowRef}
          type="button"
          title={menuLabel}
          aria-label={menuLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
          disabled={disabled}
          onClick={() => onOpenChange(!open)}
          className={`w-[26px] shrink-0 rounded-r-[9px] flex items-center justify-center ${HALF_CLASS}`}
        >
          <ChevronDown
            className={`w-[13px] h-[13px] transition-transform duration-150 ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>
      <ForgePopover
        open={open}
        anchorRef={arrowRef}
        alignRef={groupRef}
        onClose={() => onOpenChange(false)}
        width={popoverWidth}
        role="dialog"
      >
        {children}
      </ForgePopover>
    </>
  );
};
