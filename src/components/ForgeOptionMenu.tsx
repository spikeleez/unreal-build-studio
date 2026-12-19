import React, { useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { ForgePopover } from "./ForgePopover";

export interface ForgeOptionMenuItem<T extends string> {
  id: T;
  title: string;
  description?: string;
  icon?: React.ReactNode;
}

export interface ForgeOptionMenuProps<T extends string> {
  value: T;
  options: ForgeOptionMenuItem<T>[];
  onChange: (id: T) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
  menuWidth?: number;
}

/**
 * Single-choice dropdown whose options carry an icon and a description,
 * for choices a native select cannot explain.
 */
export const ForgeOptionMenu = <T extends string>({
  value,
  options,
  onChange,
  label,
  disabled = false,
  className = "",
  menuWidth = 380,
}: ForgeOptionMenuProps<T>): React.ReactElement => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const selected = options.find((option) => option.id === value) ?? options[0];

  const handleSelect = (id: T) => {
    setOpen(false);
    if (id !== value) onChange(id);
  };

  return (
    <div className={`relative min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className="h-[40px] w-full min-w-0 pl-[12px] pr-[10px] rounded-[11px] border border-[var(--border-control)] bg-[var(--surface-control)] hover:bg-[var(--surface-control-hover)] shadow-[var(--shadow-control)] flex items-center gap-[9px] text-left cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
      >
        {selected?.icon && (
          <span className="text-[var(--profile-ink)] shrink-0 flex items-center">
            {selected.icon}
          </span>
        )}
        <span className="min-w-0 flex-1 flex flex-col">
          {label && (
            <span className="text-[10px] leading-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--label-secondary)]">
              {label}
            </span>
          )}
          <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] truncate">
            {selected?.title}
          </span>
        </span>
        <ChevronDown
          className={`w-[15px] h-[15px] text-[var(--label-secondary)] shrink-0 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      <ForgePopover
        open={open}
        anchorRef={triggerRef}
        onClose={() => setOpen(false)}
        width={menuWidth}
        id={listId}
        role="listbox"
        className="p-[6px] flex flex-col gap-[2px]"
      >
            {options.map((option) => {
              const isSelected = option.id === value;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelect(option.id)}
                  className={`w-full px-[10px] py-[8px] rounded-[9px] flex items-start gap-[10px] text-left cursor-pointer transition-colors ${
                    isSelected ? "bg-[var(--fill-primary)]" : "hover:bg-[var(--fill-hover)]"
                  }`}
                >
                  {option.icon && (
                    <span
                      className={`mt-[1px] shrink-0 flex items-center ${
                        isSelected ? "text-[var(--profile-ink)]" : "text-[var(--label-secondary)]"
                      }`}
                    >
                      {option.icon}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 flex flex-col gap-[2px]">
                    <span className="text-[12.5px] leading-[16px] font-semibold text-[var(--label-primary)]">
                      {option.title}
                    </span>
                    {option.description && (
                      <span className="text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
                        {option.description}
                      </span>
                    )}
                  </span>
                  <Check
                    className={`mt-[2px] w-[14px] h-[14px] shrink-0 text-[var(--profile-ink)] ${
                      isSelected ? "opacity-100" : "opacity-0"
                    }`}
                  />
                </button>
              );
            })}
      </ForgePopover>
    </div>
  );
};
