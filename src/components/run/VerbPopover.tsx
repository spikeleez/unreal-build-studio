import React from "react";
import { ForgePopover } from "../ForgePopover";
import { ForgeButton } from "../ForgeUI";

const POPOVER_WIDTH = 392;

/** Choices of a run button, with the same action at the end of the list. */
export const VerbPopover: React.FC<{
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  runIcon: React.ReactNode;
  runLabel: string;
  runDisabled?: boolean;
  onRun: () => void;
  children: React.ReactNode;
}> = ({ open, anchorRef, onClose, runIcon, runLabel, runDisabled = false, onRun, children }) => (
  <ForgePopover
    open={open}
    anchorRef={anchorRef}
    onClose={onClose}
    align="end"
    width={POPOVER_WIDTH}
    role="dialog"
  >
    <div className="px-[14px] pt-[14px] pb-[12px] flex flex-col gap-[16px]">{children}</div>
    <div className="sticky bottom-0 px-[14px] py-[12px] border-t border-[var(--divider)] bg-[var(--glass-bg)]">
      <ForgeButton
        variant="primary"
        disabled={runDisabled}
        className="w-full"
        onClick={() => {
          onClose();
          onRun();
        }}
      >
        {runIcon}
        <span className="min-w-0 truncate">{runLabel}</span>
      </ForgeButton>
    </div>
  </ForgePopover>
);
