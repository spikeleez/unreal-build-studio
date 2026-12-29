import React from "react";
import { useI18n } from "../../i18n";
import type { TraySnapshot } from "../../types/models";
import { ForgeButton } from "../ForgeUI";
import { describeRunningTask } from "./runningTaskText";

/** Confirmation shown in its own window, for a stop or a quit asked from the tray menu. */
export const RunningTaskPrompt: React.FC<{
  mode: "exit" | "cancel";
  snapshot: TraySnapshot | null;
  elapsedSecs: number;
  onKeepRunning: () => void;
  onInterrupt: () => void;
}> = ({ mode, snapshot, elapsedSecs, onKeepRunning, onInterrupt }) => {
  const { t } = useI18n();
  const isCancel = mode === "cancel";

  return (
    <div
      role="alertdialog"
      aria-labelledby="running-task-title"
      className="w-full forge-floating-surface border border-[var(--divider)] rounded-[16px] shadow-[var(--shadow-popover)] overflow-hidden flex flex-col"
    >
      <div className="p-[26px] flex flex-col gap-[10px]">
        <h2
          id="running-task-title"
          className="m-0 text-[18px] leading-[23px] font-bold text-[var(--label-primary)]"
        >
          {isCancel
            ? t("Cancelar a build?", "Cancel the build?")
            : t("Sair e cancelar a build?", "Quit and cancel the build?")}
        </h2>
        <p className="m-0 text-[13px] leading-[19px] text-[var(--label-secondary)]">
          {describeRunningTask(
            snapshot?.activeProfile?.name ?? t("Projeto", "Project"),
            snapshot?.stage,
            elapsedSecs,
            t
          )}
        </p>
      </div>
      <div className="px-[26px] py-[16px] border-t border-[var(--divider)] flex items-center justify-end gap-[10px]">
        <ForgeButton variant="ghost" onClick={onKeepRunning}>
          {t("Deixar terminar", "Let it finish")}
        </ForgeButton>
        <ForgeButton variant="danger" onClick={onInterrupt}>
          {isCancel ? t("Cancelar a build", "Cancel the build") : t("Sair e cancelar", "Quit and cancel")}
        </ForgeButton>
      </div>
    </div>
  );
};
