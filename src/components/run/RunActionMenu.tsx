import React from "react";
import { Check, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { useI18n } from "../../i18n";
import { ForgeIconButton } from "../ForgeIconButton";
import type { RunAction } from "./useRunActions";

interface RunActionRowProps {
  action: RunAction;
  current: boolean;
  onRun: () => void;
  onConfigure: () => void;
}

const RunActionRow: React.FC<RunActionRowProps> = ({ action, current, onRun, onConfigure }) => {
  const { t } = useI18n();
  const { label } = action;
  const detail = action.menuDetail ?? action.detail;
  const isSequence = action.kind === "sequence";

  return (
    <li className="flex items-center gap-[2px] min-w-0">
      <button
        type="button"
        title={action.title}
        aria-label={t(`Rodar ${label}`, `Run ${label}`)}
        aria-current={current || undefined}
        onClick={onRun}
        className="min-w-0 flex-1 min-h-[34px] rounded-[8px] px-[9px] py-[6px] flex items-center gap-[10px] text-left cursor-pointer transition-colors hover:bg-[var(--fill-hover)]"
      >
        <span className="shrink-0 flex items-center text-[var(--label-secondary)]">
          {action.icon}
        </span>
        <span className="min-w-0 flex-1 flex flex-col">
          <span className="truncate text-[12.5px] leading-[17px] font-medium text-[var(--label-primary)]">
            {label}
          </span>
          {detail && (
            <span className="truncate text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
              {detail}
            </span>
          )}
        </span>
        {current && <Check className="w-[14px] h-[14px] shrink-0 text-[var(--profile-ink)]" />}
      </button>
      <ForgeIconButton
        label={
          isSequence
            ? t(`Editar ${label}`, `Edit ${label}`)
            : t(`Opções de ${label}`, `${label} options`)
        }
        onClick={onConfigure}
      >
        {isSequence ? (
          <Pencil className="w-[13px] h-[13px]" />
        ) : (
          <SlidersHorizontal className="w-[13px] h-[13px]" />
        )}
      </ForgeIconButton>
    </li>
  );
};

export interface RunActionMenuProps {
  actions: readonly RunAction[];
  currentId: string;
  onRun: (action: RunAction) => void;
  onConfigure: (action: RunAction) => void;
  onCreateSequence: () => void;
}

/** Every action of the project. A click on one runs it; the icon beside it opens its choices. */
export const RunActionMenu: React.FC<RunActionMenuProps> = ({
  actions,
  currentId,
  onRun,
  onConfigure,
  onCreateSequence,
}) => {
  const { t } = useI18n();
  const rowsOf = (kind: RunAction["kind"]) =>
    actions
      .filter((action) => action.kind === kind)
      .map((action) => (
        <RunActionRow
          key={action.id}
          action={action}
          current={action.id === currentId}
          onRun={() => onRun(action)}
          onConfigure={() => onConfigure(action)}
        />
      ));

  return (
    <>
      <ul className="m-0 p-[6px] list-none flex flex-col gap-[1px]">{rowsOf("verb")}</ul>
      <div className="p-[6px] border-t border-[var(--divider)]">
        <ul className="m-0 p-0 list-none flex flex-col gap-[1px]">{rowsOf("sequence")}</ul>
        <button
          type="button"
          title={t("Várias builds em um clique", "Several builds in one click")}
          onClick={onCreateSequence}
          className="w-full h-[34px] rounded-[8px] px-[9px] flex items-center gap-[10px] text-left text-[12.5px] leading-[16px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors"
        >
          <Plus className="w-[14px] h-[14px] shrink-0" />
          {t("Nova lista de builds", "New list of builds")}
        </button>
      </div>
    </>
  );
};
