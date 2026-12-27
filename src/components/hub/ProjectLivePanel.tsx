import React, { useState } from "react";
import {
  Archive,
  CloudUpload,
  Copy,
  GitBranch,
  Loader2,
  SkipForward,
  SquareTerminal,
  X,
} from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useElapsedSecs } from "../../hooks/useElapsedSecs";
import { useRunLog } from "../../hooks/useRunLog";
import { useI18n } from "../../i18n";
import { formatDurationSecs } from "../../utils/format";
import { describeQueuedBuild, findRunningBuild } from "../../utils/queuedBuild";
import { describePipelineStage, type PipelineStageKind } from "../../utils/pipelineStages";
import { BrandIconSteamMono, BrandIconUnreal } from "../BrandIcons";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeConfirmDialog } from "../ForgeUI";
import { SteamGuardInline } from "../steam/SteamGuardInline";
import type { ProjectSlotProps } from "./hubProject";

const STAGE_ICONS: Record<PipelineStageKind, React.ReactNode> = {
  prepare: <Loader2 className="w-[15px] h-[15px] animate-spin" />,
  git: <GitBranch className="w-[15px] h-[15px]" />,
  unreal: <BrandIconUnreal className="w-[15px] h-[15px]" />,
  zip: <Archive className="w-[15px] h-[15px]" />,
  copy: <Copy className="w-[15px] h-[15px]" />,
  cloud: <CloudUpload className="w-[15px] h-[15px]" />,
  steam: <BrandIconSteamMono className="w-[15px] h-[15px]" />,
};

const StageSegments: React.FC<{ current: number; total: number }> = ({ current, total }) => (
  <div className="flex items-center gap-[4px]" aria-hidden="true">
    {Array.from({ length: Math.max(1, total) }, (_, index) => {
      const position = index + 1;
      return (
        <span
          key={position}
          className="relative h-[4px] flex-1 rounded-full bg-[var(--fill-hover)] overflow-hidden"
        >
          {position < current && <span className="absolute inset-0 forge-progress-gradient" />}
          {position === current && (
            <span className="forge-stage-sweep absolute inset-y-0 left-0 w-[45%] rounded-full forge-progress-gradient" />
          )}
        </span>
      );
    })}
  </div>
);

const LastLogLine: React.FC = () => {
  const lines = useRunLog();
  const last = lines[lines.length - 1]?.text.trim();
  return (
    <span className="forge-terminal-mono min-w-0 flex-1 truncate text-[11px] leading-[15px] text-[var(--label-tertiary)]">
      {last || "\u00a0"}
    </span>
  );
};

/** Takes the place of the run bar and of the status line while the project builds. */
export const ProjectLivePanel: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  const { history, progress, runStartedAt, openSurface, buildQueue, showToast } = useWorkspace();
  const elapsed = useElapsedSecs(runStartedAt);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const stage = describePipelineStage(progress?.stage, t);
  const running = findRunningBuild(buildQueue.queue, project.profile.id);
  const batch = running?.batch ?? null;
  const hasNextInClick = Boolean(batch && batch.index < batch.total);
  const queued = buildQueue.queue.items.filter(
    (item) =>
      item.status === "pending" &&
      item.profileId === project.profile.id &&
      (!batch || item.batch?.id !== batch.id)
  ).length;

  const skipToNext = () =>
    void api.cancelPipeline(true).catch((e: unknown) => showToast(String(e)));

  const cancel = async () => {
    setCancelling(true);
    setConfirmingCancel(false);
    try {
      await api.cancelPipeline();
    } catch (e) {
      setCancelling(false);
      showToast(String(e));
    }
  };

  return (
    <div className="flex flex-col gap-[9px]" role="status" aria-live="polite">
      <div className="flex items-center gap-[9px] min-w-0">
        <span className="shrink-0 text-[var(--profile-ink)]">{STAGE_ICONS[stage.kind]}</span>
        <span className="min-w-0 truncate text-[13px] leading-[17px] font-semibold text-[var(--label-primary)]">
          {cancelling ? t("Cancelando", "Cancelling") : stage.label}
        </span>
        {running && (
          <span className="min-w-0 truncate text-[12px] leading-[16px] text-[var(--label-secondary)]">
            {[
              batch && batch.total > 1 && t(`${batch.index} de ${batch.total}`, `${batch.index} of ${batch.total}`),
              describeQueuedBuild(running, history),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
        <span className="shrink-0 text-[12px] leading-[16px] tabular-nums text-[var(--label-secondary)]">
          {formatDurationSecs(elapsed)}
        </span>
        {queued > 0 && (
          <span className="shrink-0 text-[12px] leading-[16px] text-[var(--label-secondary)]">
            {t(`mais ${queued} na fila`, `${queued} more queued`)}
          </span>
        )}
        <span className="flex-1" />
        <ForgeIconButton
          label={t("Abrir o console", "Open the console")}
          onClick={() => openSurface("console")}
        >
          <SquareTerminal className="w-[16px] h-[16px]" />
        </ForgeIconButton>
        {hasNextInClick && (
          <ForgeIconButton
            label={t("Pular para a próxima build", "Skip to the next build")}
            disabled={cancelling}
            onClick={skipToNext}
          >
            <SkipForward className="w-[16px] h-[16px]" />
          </ForgeIconButton>
        )}
        <ForgeIconButton
          label={
            hasNextInClick
              ? t("Cancelar todas", "Cancel all")
              : t("Cancelar a build", "Cancel the build")
          }
          disabled={cancelling}
          onClick={() => setConfirmingCancel(true)}
        >
          <X className="w-[16px] h-[16px]" />
        </ForgeIconButton>
      </div>
      <StageSegments current={progress?.stageIndex ?? 0} total={progress?.totalStages ?? 1} />
      <div className="flex items-center min-w-0">
        <LastLogLine />
      </div>
      <SteamGuardInline project={project} />
      <ForgeConfirmDialog
        open={confirmingCancel}
        title={
          hasNextInClick
            ? t("Cancelar esta build e as próximas?", "Cancel this build and the next ones?")
            : t("Cancelar esta build?", "Cancel this build?")
        }
        message={t(
          "O que já foi gerado continua no disco e a versão não avança.",
          "Files already generated stay on disk and the version does not advance."
        )}
        confirmLabel={t("Cancelar build", "Cancel build")}
        cancelLabel={t("Continuar", "Keep running")}
        onCancel={() => setConfirmingCancel(false)}
        onConfirm={() => void cancel()}
      />
    </div>
  );
};
