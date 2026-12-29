import React, { useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUp, Loader2, Pause, Play, X } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useProjectName, useRunningName } from "../../app/hooks/useProjectName";
import { useElapsedSecs } from "../../hooks/useElapsedSecs";
import { useI18n } from "../../i18n";
import type { QueuedBuild } from "../../types/automation";
import {
  pipelineModeLabel,
  queuePausedReasonLabel,
  scheduleOverridesBadges,
} from "../../utils/automationLabels";
import { formatDurationSecs } from "../../utils/format";
import { engineSeriesLabel } from "../../utils/pluginPackages";
import { describePipelineStage } from "../../utils/pipelineStages";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeButton, ForgeCallout, ForgeConfirmDialog } from "../ForgeUI";
import { SurfaceRows, SurfaceSection } from "../surface/ForgeSurface";

const LiveRunRow: React.FC = () => {
  const { t } = useI18n();
  const { openSurface, progress, runStartedAt } = useWorkspace();
  const elapsed = useElapsedSecs(runStartedAt);
  const name = useRunningName();

  return (
    <button
      type="button"
      onClick={() => openSurface("console", { returnTo: "activity" })}
      title={t("Abrir o console", "Open the console")}
      className="w-full px-[14px] py-[10px] flex items-start gap-[10px] text-left cursor-pointer first:rounded-t-[12px] last:rounded-b-[12px] hover:bg-[var(--fill-hover)] transition-colors"
    >
      <Loader2 className="mt-[2px] w-[14px] h-[14px] shrink-0 animate-spin text-[var(--profile-ink)]" />
      <span className="min-w-0 flex-1 flex flex-col gap-[2px]">
        <span className="truncate text-[13px] leading-[17px] font-medium text-[var(--label-primary)]">
          {name ?? "Unreal Build Studio"}
        </span>
        <span className="truncate text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
          {describePipelineStage(progress?.stage, t).label}
        </span>
      </span>
      <span className="shrink-0 text-[11.5px] leading-[17px] tabular-nums text-[var(--label-secondary)]">
        {formatDurationSecs(elapsed)}
      </span>
    </button>
  );
};

interface QueuedBuildRowProps {
  item: QueuedBuild;
  isFirst: boolean;
  isLast: boolean;
}

const QueuedBuildRow: React.FC<QueuedBuildRowProps> = ({ item, isFirst, isLast }) => {
  const { t } = useI18n();
  const { buildQueue, showToast } = useWorkspace();
  const projectName = useProjectName();
  const attempt = (action: Promise<void>) => void action.catch((e) => showToast(String(e)));

  const details = [
    pipelineModeLabel(item.mode, t),
    item.pluginTarget && engineSeriesLabel(item.pluginTarget.engineVersion),
    ...scheduleOverridesBadges(item.overrides, t),
    item.batch &&
      item.batch.total > 1 &&
      t(`${item.batch.index} de ${item.batch.total}`, `${item.batch.index} of ${item.batch.total}`),
  ].filter(Boolean);

  return (
    <div className="px-[14px] py-[9px] flex items-center gap-[10px]">
      <div className="min-w-0 flex-1 flex flex-col gap-[2px]">
        <span className="truncate text-[13px] leading-[17px] font-medium text-[var(--label-primary)]">
          {projectName(item.profileId, item.profileName)}
        </span>
        <span className="truncate text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
          {details.join(" · ")}
        </span>
      </div>
      <div className="shrink-0 flex items-center">
        {!isFirst && (
          <>
            <ForgeIconButton
              size="sm"
              label={t("Passar para a frente de todas", "Move to the front")}
              onClick={() => attempt(buildQueue.move(item.id, "top"))}
            >
              <ChevronsUp className="w-[14px] h-[14px]" />
            </ForgeIconButton>
            <ForgeIconButton
              size="sm"
              label={t("Subir", "Move up")}
              onClick={() => attempt(buildQueue.move(item.id, "up"))}
            >
              <ArrowUp className="w-[14px] h-[14px]" />
            </ForgeIconButton>
          </>
        )}
        {!isLast && (
          <ForgeIconButton
            size="sm"
            label={t("Descer", "Move down")}
            onClick={() => attempt(buildQueue.move(item.id, "down"))}
          >
            <ArrowDown className="w-[14px] h-[14px]" />
          </ForgeIconButton>
        )}
        <ForgeIconButton
          size="sm"
          label={t("Tirar da fila", "Remove from the queue")}
          onClick={() => attempt(buildQueue.remove(item.id))}
        >
          <X className="w-[14px] h-[14px]" />
        </ForgeIconButton>
      </div>
    </div>
  );
};

/** The build in progress and the ones waiting for it. Draws nothing while everything is idle. */
export const QueueSection: React.FC = () => {
  const { t } = useI18n();
  const { buildQueue, isRunning, showToast } = useWorkspace();
  const [confirmingClear, setConfirmingClear] = useState(false);
  const { queue } = buildQueue;
  const pending = queue.items.filter((item) => item.status === "pending");

  if (!isRunning && pending.length === 0 && !queue.paused) return null;

  const attempt = (action: Promise<void>) => void action.catch((e) => showToast(String(e)));

  return (
    <SurfaceSection
      title={isRunning ? t("Agora", "Now") : t("Fila", "Queue")}
      action={
        <>
          {pending.length > 1 && (
            <ForgeButton size="sm" variant="ghost" onClick={() => setConfirmingClear(true)}>
              {t("Esvaziar a fila", "Empty the queue")}
            </ForgeButton>
          )}
          {(pending.length > 0 || queue.paused) && (
            <ForgeButton size="sm" onClick={() => attempt(buildQueue.setPaused(!queue.paused))}>
              {queue.paused ? (
                <Play className="w-[13px] h-[13px]" />
              ) : (
                <Pause className="w-[13px] h-[13px]" />
              )}
              {queue.paused ? t("Retomar a fila", "Resume the queue") : t("Pausar a fila", "Pause the queue")}
            </ForgeButton>
          )}
        </>
      }
    >
      {queue.paused && (
        <ForgeCallout tone="yellow">{queuePausedReasonLabel(queue.pausedReason, t)}</ForgeCallout>
      )}
      {(isRunning || pending.length > 0) && (
        <SurfaceRows>
          {isRunning && <LiveRunRow />}
          {pending.map((item, index) => (
            <QueuedBuildRow
              key={item.id}
              item={item}
              isFirst={index === 0}
              isLast={index === pending.length - 1}
            />
          ))}
        </SurfaceRows>
      )}
      <ForgeConfirmDialog
        open={confirmingClear}
        title={t("Esvaziar a fila?", "Empty the queue?")}
        message={t(
          `As ${pending.length} builds que ainda não começaram saem da fila. A build atual continua.`,
          `The ${pending.length} builds that have not started leave the queue. The current build goes on.`
        )}
        confirmLabel={t("Esvaziar", "Empty")}
        cancelLabel={t("Cancelar", "Cancel")}
        onCancel={() => setConfirmingClear(false)}
        onConfirm={() => {
          setConfirmingClear(false);
          attempt(buildQueue.clear());
        }}
      />
    </SurfaceSection>
  );
};
