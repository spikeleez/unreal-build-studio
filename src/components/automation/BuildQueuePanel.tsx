import React, { useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUp, ListPlus, Pause, Play, Trash2, X } from "lucide-react";
import { useI18n } from "../../i18n";
import type { BuildProfile, PipelineActionMode } from "../../types/models";
import type { BuildQueueController } from "../../hooks/useBuildQueue";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeFieldLabel,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeSwitch,
} from "../ForgeUI";
import { formatRelativePtBr } from "../../utils/format";
import {
  buildTriggerLabel,
  pipelineModeLabel,
  QUEUEABLE_MODES,
  queuePausedReasonLabel,
  scheduleOverridesBadges,
} from "../../utils/automationLabels";
import { ProfileMultiSelect } from "./ProfileMultiSelect";

const IconButton: React.FC<{
  title: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}> = ({ title, onClick, disabled, children }) => (
  <button
    type="button"
    title={title}
    disabled={disabled}
    onClick={onClick}
    className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-[8px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-tertiary)] cursor-pointer transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
  >
    {children}
  </button>
);

export const BuildQueuePanel: React.FC<{
  controller: BuildQueueController;
  profiles: BuildProfile[];
  activeProfileId: string | null;
  onError: (message: string) => void;
}> = ({ controller, profiles, activeProfileId, onError }) => {
  const { t, lang } = useI18n();
  const { queue } = controller;
  const [selectedProfileIds, setSelectedProfileIds] = useState<string[]>(
    activeProfileId ? [activeProfileId] : []
  );
  const [mode, setMode] = useState<PipelineActionMode>("full_pipeline");

  const pendingCount = queue.items.filter((i) => i.status === "pending").length;
  const firstPendingIndex = queue.items.findIndex((i) => i.status === "pending");
  const guard = (action: Promise<void>) =>
    action.catch((e) => onError(String(e)));

  const handleEnqueue = () => {
    if (selectedProfileIds.length === 0) return;
    const ordered = profiles
      .filter((p) => selectedProfileIds.includes(p.id))
      .map((p) => ({ profileId: p.id, mode }));
    void guard(controller.enqueue(ordered));
  };

  return (
    <ForgeCard className="flex flex-col gap-[18px]">
      <div className="flex items-start justify-between gap-[16px]">
        <div className="flex flex-col gap-[4px]">
          <h2 className="text-[15px] leading-[19px] font-semibold text-[var(--label-primary)] m-0">
            {t("Fila de builds", "Build queue")}
          </h2>
          <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] m-0">
            {t(
              "Builds rodam em sequência, uma de cada vez, na ordem abaixo.",
              "Builds run in sequence, one at a time, in the order below."
            )}
          </p>
        </div>
        <div className="flex items-center gap-[8px] shrink-0">
          <ForgeButton
            size="sm"
            onClick={() => void guard(controller.setPaused(!queue.paused))}
          >
            {queue.paused ? <Play className="w-[14px] h-[14px]" /> : <Pause className="w-[14px] h-[14px]" />}
            {queue.paused ? t("Retomar", "Resume") : t("Pausar", "Pause")}
          </ForgeButton>
          <ForgeButton
            size="sm"
            variant="ghost"
            disabled={pendingCount === 0}
            onClick={() => void guard(controller.clear())}
          >
            <Trash2 className="w-[14px] h-[14px]" />
            {t("Limpar pendentes", "Clear pending")}
          </ForgeButton>
        </div>
      </div>

      {queue.paused && (
        <ForgeCallout tone="yellow">{queuePausedReasonLabel(queue.pausedReason, t)}</ForgeCallout>
      )}

      <div className="grid grid-cols-1 md:grid-cols-[1fr_220px_auto] gap-[14px] items-end">
        <ForgeFieldLabel label={t("Perfis", "Profiles")}>
          <ProfileMultiSelect
            profiles={profiles}
            selectedIds={selectedProfileIds}
            onChange={setSelectedProfileIds}
          />
        </ForgeFieldLabel>
        <ForgeFieldLabel label={t("Ação", "Action")}>
          <ForgeSelect
            value={mode}
            onChange={(e) => setMode(e.target.value as PipelineActionMode)}
          >
            {QUEUEABLE_MODES.map((m) => (
              <option key={m} value={m}>
                {pipelineModeLabel(m, t)}
              </option>
            ))}
          </ForgeSelect>
        </ForgeFieldLabel>
        <ForgeButton
          variant="primary"
          disabled={selectedProfileIds.length === 0}
          onClick={handleEnqueue}
        >
          <ListPlus className="w-[16px] h-[16px]" />
          {t("Adicionar à fila", "Add to queue")}
        </ForgeButton>
      </div>

      <div className="flex items-center justify-between gap-[16px] rounded-[12px] bg-[var(--fill-tertiary)] px-[16px] py-[12px]">
        <div className="flex flex-col gap-[2px]">
          <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)]">
            {t("Pausar a fila quando uma build falhar", "Pause the queue when a build fails")}
          </span>
          <span className="text-[11px] leading-[14px] text-[var(--label-secondary)]">
            {t(
              "Desativado: a fila continua com o próximo perfil mesmo após uma falha.",
              "Off: the queue moves on to the next profile even after a failure."
            )}
          </span>
        </div>
        <ForgeSwitch
          checked={queue.stopOnFailure}
          onChange={(v) => void guard(controller.setStopOnFailure(v))}
        />
      </div>

      {queue.items.length === 0 ? (
        <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] m-0 py-[6px]">
          {t(
            "A fila está vazia. Adicione perfis acima ou crie um agendamento.",
            "The queue is empty. Add profiles above or create a schedule."
          )}
        </p>
      ) : (
        <ol className="flex flex-col gap-[8px] m-0 p-0 list-none">
          {queue.items.map((item, index) => {
            const running = item.status === "running";
            const itemBadges = scheduleOverridesBadges(item.overrides, t);
            return (
              <li
                key={item.id}
                className={`flex items-center gap-[14px] rounded-[12px] border px-[14px] py-[10px] ${
                  running
                    ? "forge-card-highlighted"
                    : "border-[var(--divider)] bg-[var(--fill-tertiary)]"
                }`}
              >
                <span className="w-[22px] text-[12px] font-semibold text-[var(--label-secondary)] text-center">
                  {index + 1}
                </span>
                <div className="flex flex-col gap-[3px] flex-1 min-w-0">
                  <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] truncate">
                    {item.profileName}
                  </span>
                  <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] truncate">
                    {pipelineModeLabel(item.mode, t)}
                    {itemBadges.length > 0 ? ` · ${itemBadges.join(" · ")}` : ""} ·{" "}
                    {buildTriggerLabel(item.trigger, t)} ·{" "}
                    {formatRelativePtBr(item.enqueuedAt, lang)}
                  </span>
                </div>
                {running ? (
                  <ForgeStatusBadge tone="cyan">{t("Executando", "Running")}</ForgeStatusBadge>
                ) : (
                  <div className="flex items-center gap-[2px] shrink-0">
                    <IconButton
                      title={t("Mover para o topo", "Move to top")}
                      disabled={index === firstPendingIndex}
                      onClick={() => void guard(controller.move(item.id, "top"))}
                    >
                      <ChevronsUp className="w-[15px] h-[15px]" />
                    </IconButton>
                    <IconButton
                      title={t("Subir", "Move up")}
                      disabled={index === firstPendingIndex}
                      onClick={() => void guard(controller.move(item.id, "up"))}
                    >
                      <ArrowUp className="w-[15px] h-[15px]" />
                    </IconButton>
                    <IconButton
                      title={t("Descer", "Move down")}
                      disabled={index === queue.items.length - 1}
                      onClick={() => void guard(controller.move(item.id, "down"))}
                    >
                      <ArrowDown className="w-[15px] h-[15px]" />
                    </IconButton>
                    <IconButton
                      title={t("Remover da fila", "Remove from queue")}
                      onClick={() => void guard(controller.remove(item.id))}
                    >
                      <X className="w-[15px] h-[15px]" />
                    </IconButton>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </ForgeCard>
  );
};
