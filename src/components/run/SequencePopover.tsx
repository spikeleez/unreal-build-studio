import React from "react";
import { Layers, Pencil, Plus } from "lucide-react";
import { useI18n } from "../../i18n";
import type { BuildProfile, BuildSequence } from "../../types/models";
import { describeStep, resolveStep } from "../../utils/buildSteps";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgePopover } from "../ForgePopover";
import { ForgeButton } from "../ForgeUI";
import { sequenceLabel, sequenceSummary } from "./stepPresentation";

const POPOVER_WIDTH = 372;

export interface SequencePopoverProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  profile: BuildProfile;
  sequences: readonly BuildSequence[];
  onRun: (sequence: BuildSequence) => void;
  onEdit: (sequence: BuildSequence) => void;
  onCreate: () => void;
}

/** Every sequence of the project: a click on one runs it. */
export const SequencePopover: React.FC<SequencePopoverProps> = ({
  open,
  anchorRef,
  onClose,
  profile,
  sequences,
  onRun,
  onEdit,
  onCreate,
}) => {
  const { t } = useI18n();
  const closeAnd = (action: () => void) => () => {
    onClose();
    action();
  };

  return (
    <ForgePopover
      open={open}
      anchorRef={anchorRef}
      onClose={onClose}
      align="end"
      width={POPOVER_WIDTH}
      role="dialog"
    >
      <ul className="m-0 p-[6px] list-none flex flex-col gap-[1px]">
        {sequences.map((sequence) => {
          const label = sequenceLabel(sequence, t);
          return (
            <li key={sequence.id} className="flex items-center gap-[2px] min-w-0">
              <button
                type="button"
                title={sequenceSummary(profile, sequence)}
                aria-label={t(`Rodar ${label}`, `Run ${label}`)}
                onClick={closeAnd(() => onRun(sequence))}
                className="min-w-0 flex-1 rounded-[8px] px-[9px] py-[7px] flex items-start gap-[10px] text-left cursor-pointer transition-colors hover:bg-[var(--fill-hover)]"
              >
                <Layers className="w-[14px] h-[14px] mt-[1px] shrink-0 text-[var(--label-secondary)]" />
                <span className="min-w-0 flex flex-col gap-[2px]">
                  <span className="truncate text-[12.5px] leading-[16px] font-medium text-[var(--label-primary)]">
                    {label}
                  </span>
                  <span className="truncate text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
                    {sequence.steps
                      .map((step) => describeStep(resolveStep(profile, step)))
                      .join(" · ")}
                  </span>
                </span>
              </button>
              <ForgeIconButton
                label={t(`Editar ${label}`, `Edit ${label}`)}
                onClick={closeAnd(() => onEdit(sequence))}
              >
                <Pencil className="w-[13px] h-[13px]" />
              </ForgeIconButton>
            </li>
          );
        })}
      </ul>
      <div className="sticky bottom-0 p-[6px] border-t border-[var(--divider)] bg-[var(--glass-bg)]">
        <ForgeButton variant="ghost" className="w-full" onClick={closeAnd(onCreate)}>
          <Plus className="w-[14px] h-[14px]" />
          {t("Nova lista de builds", "New list of builds")}
        </ForgeButton>
      </div>
    </ForgePopover>
  );
};
