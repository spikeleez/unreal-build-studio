import React, { useEffect, useRef } from "react";
import { ForgePopover, type ForgePopoverAlign } from "./ForgePopover";

export interface ForgeMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  /** Short value at the right edge, such as the current choice. */
  meta?: string;
  tone?: "default" | "danger";
  disabled?: boolean;
  onSelect: () => void;
}

/** Items of a group stay together; groups are split by a divider. */
export type ForgeMenuGroup = readonly ForgeMenuItem[];

export interface ForgeMenuProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  groups: readonly ForgeMenuGroup[];
  label: string;
  align?: ForgePopoverAlign;
  width?: number;
}

const ITEM_TONE: Record<NonNullable<ForgeMenuItem["tone"]>, string> = {
  default:
    "text-[var(--label-primary)] hover:bg-[var(--fill-hover)] focus-visible:bg-[var(--fill-hover)]",
  danger: "text-[var(--red)] hover:bg-[var(--tint-red)] focus-visible:bg-[var(--tint-red)]",
};

const ICON_TONE: Record<NonNullable<ForgeMenuItem["tone"]>, string> = {
  default: "text-[var(--label-secondary)]",
  danger: "text-[var(--red)]",
};

function moveFocus(list: HTMLElement, key: string): boolean {
  const items = Array.from(list.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'));
  if (items.length === 0) return false;
  const current = items.indexOf(document.activeElement as HTMLElement);
  const targets: Record<string, number> = {
    ArrowDown: (current + 1) % items.length,
    ArrowUp: (current <= 0 ? items.length : current) - 1,
    Home: 0,
    End: items.length - 1,
  };
  if (!(key in targets)) return false;
  items[targets[key]].focus();
  return true;
}

/** Flat list of actions. It never opens another menu. */
export const ForgeMenu: React.FC<ForgeMenuProps> = ({
  open,
  anchorRef,
  onClose,
  groups,
  label,
  align = "end",
  width = 236,
}) => {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) listRef.current?.focus({ preventScroll: true });
  }, [open]);

  return (
    <ForgePopover
      open={open}
      anchorRef={anchorRef}
      onClose={onClose}
      align={align}
      width={width}
    >
      <div
        ref={listRef}
        role="menu"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (moveFocus(e.currentTarget, e.key)) e.preventDefault();
          else if (e.key === "Tab") onClose();
        }}
        className="p-[6px] flex flex-col outline-none"
      >
        {groups
          .filter((group) => group.length > 0)
          .map((group, index) => (
            <div
              key={group[0].id}
              role="group"
              className={`flex flex-col gap-[1px] ${
                index > 0 ? "mt-[5px] pt-[5px] border-t border-[var(--divider)]" : ""
              }`}
            >
              {group.map((item) => {
                const tone = item.tone ?? "default";
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    onClick={() => {
                      onClose();
                      // What the item opens gives focus back to the element that had it.
                      anchorRef.current?.focus({ preventScroll: true });
                      item.onSelect();
                    }}
                    className={`h-[32px] w-full shrink-0 rounded-[8px] px-[9px] flex items-center gap-[10px] text-left text-[12.5px] leading-[16px] outline-none cursor-pointer transition-colors disabled:opacity-40 disabled:pointer-events-none ${ITEM_TONE[tone]}`}
                  >
                    {item.icon && (
                      <span
                        className={`w-[16px] shrink-0 flex items-center justify-center ${ICON_TONE[tone]}`}
                      >
                        {item.icon}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.meta && (
                      <span className="shrink-0 max-w-[96px] truncate text-[11px] text-[var(--label-secondary)]">
                        {item.meta}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
      </div>
    </ForgePopover>
  );
};
