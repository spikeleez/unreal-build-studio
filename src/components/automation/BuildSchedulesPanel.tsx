import React, { useState } from "react";
import { CalendarPlus, Copy, Pencil, PlayCircle, Trash2 } from "lucide-react";
import { useI18n } from "../../i18n";
import type { BuildProfile } from "../../types/models";
import type { BuildSchedule } from "../../types/automation";
import type { BuildSchedulesController } from "../../hooks/useBuildSchedules";
import { ForgeButton, ForgeCard, ForgeStatusBadge, ForgeSwitch } from "../ForgeUI";
import { formatRelativePtBr } from "../../utils/format";
import {
  formatNextScheduleRun,
  pipelineModeLabel,
  scheduleOverridesBadges,
  scheduleTriggerSummary,
} from "../../utils/automationLabels";
import { createBlankSchedule, ScheduleEditorModal } from "./ScheduleEditorModal";

export const BuildSchedulesPanel: React.FC<{
  controller: BuildSchedulesController;
  profiles: BuildProfile[];
  activeProfileId: string | null;
  onNotify: (message: string) => void;
}> = ({ controller, profiles, activeProfileId, onNotify }) => {
  const { t, lang } = useI18n();
  const [editing, setEditing] = useState<BuildSchedule | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  const profileName = (id: string) =>
    profiles.find((p) => p.id === id)?.name ?? t("Projeto removido", "Removed project");

  const openEditor = (schedule: BuildSchedule | null) => {
    setEditing(schedule ?? createBlankSchedule(activeProfileId ? [activeProfileId] : []));
    setEditorOpen(true);
  };

  const duplicateSchedule = (schedule: BuildSchedule) => {
    openEditor({
      ...schedule,
      id: "",
      name: `${schedule.name} (${t("Cópia", "Copy")})`,
      createdAt: "",
      updatedAt: "",
      state: { lastSeenCommits: {} },
    });
  };

  const guard = (action: Promise<unknown>) => action.catch((e) => onNotify(String(e)));

  const handleRunNow = (schedule: BuildSchedule) =>
    guard(
      controller.runNow(schedule.id).then((added) =>
        onNotify(
          t(
            `${added} build(s) de "${schedule.name}" adicionada(s) à fila.`,
            `${added} build(s) from "${schedule.name}" added to the queue.`
          )
        )
      )
    );

  return (
    <ForgeCard className="flex flex-col gap-[18px]">
      <div className="flex items-start justify-between gap-[16px]">
        <div className="flex flex-col gap-[4px]">
          <h2 className="text-[15px] leading-[19px] font-semibold text-[var(--label-primary)] m-0">
            {t("Agendamentos", "Schedules")}
          </h2>
          <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] m-0">
            {t(
              "Builds noturnas, intervalos fixos ou build automática a cada novo commit. Rodam enquanto o app estiver aberto (inclusive na bandeja).",
              "Nightly builds, fixed intervals, or an automatic build on every new commit. They run while the app is open (tray included)."
            )}
          </p>
        </div>
        <ForgeButton size="sm" variant="primary" onClick={() => openEditor(null)}>
          <CalendarPlus className="w-[14px] h-[14px]" />
          {t("Novo agendamento", "New schedule")}
        </ForgeButton>
      </div>

      {controller.schedules.length === 0 ? (
        <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] m-0 py-[6px]">
          {t("Nenhum agendamento criado ainda.", "No schedules created yet.")}
        </p>
      ) : (
        <div className="flex flex-col gap-[10px]">
          {controller.schedules.map((schedule) => {
            const overrideBadges = scheduleOverridesBadges(schedule.overrides, t);
            const nextRun = formatNextScheduleRun(schedule, t);
            return (
              <div
                key={schedule.id}
                className="flex items-center gap-[16px] rounded-[12px] border border-[var(--divider)] bg-[var(--fill-tertiary)] px-[16px] py-[12px]"
              >
                <div className="flex flex-col gap-[5px] flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-[6px] min-w-0">
                    <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] truncate">
                      {schedule.name}
                    </span>
                    <ForgeStatusBadge tone={schedule.enabled ? "green" : "neutral"}>
                      {schedule.enabled ? t("Ativo", "Active") : t("Pausado", "Paused")}
                    </ForgeStatusBadge>
                    {overrideBadges.map((badge) => (
                      <ForgeStatusBadge
                        key={badge}
                        tone={badge.startsWith("branch:") ? "accent" : "neutral"}
                      >
                        {badge}
                      </ForgeStatusBadge>
                    ))}
                  </div>
                  <span className="text-[12px] leading-[15px] text-[var(--label-secondary)] truncate">
                    {scheduleTriggerSummary(schedule.trigger, t, schedule.overrides?.branch)} ·{" "}
                    {pipelineModeLabel(schedule.mode, t)}
                  </span>
                  <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] truncate">
                    {schedule.profileIds.map(profileName).join(", ")} · {nextRun}
                    {schedule.state.lastTriggeredAt
                      ? ` · ${t("Último disparo", "Last run")} ${formatRelativePtBr(
                          schedule.state.lastTriggeredAt,
                          lang
                        )}`
                      : ""}
                  </span>
                  {schedule.state.lastStatusNote && !schedule.state.lastError && (
                    <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] truncate">
                      {schedule.state.lastStatusNote}
                    </span>
                  )}
                  {schedule.state.lastError && (
                    <span
                      className="text-[11px] leading-[14px] text-[var(--red)] truncate"
                      title={schedule.state.lastError}
                    >
                      {schedule.state.lastError}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-[6px] shrink-0">
                  <ForgeButton
                    size="sm"
                    variant="ghost"
                    title={t("Colocar na fila agora", "Queue now")}
                    onClick={() => void handleRunNow(schedule)}
                  >
                    <PlayCircle className="w-[15px] h-[15px]" />
                  </ForgeButton>
                  <ForgeButton
                    size="sm"
                    variant="ghost"
                    title={t("Duplicar", "Duplicate")}
                    onClick={() => duplicateSchedule(schedule)}
                  >
                    <Copy className="w-[15px] h-[15px]" />
                  </ForgeButton>
                  <ForgeButton
                    size="sm"
                    variant="ghost"
                    title={t("Editar", "Edit")}
                    onClick={() => openEditor(schedule)}
                  >
                    <Pencil className="w-[15px] h-[15px]" />
                  </ForgeButton>
                  <ForgeButton
                    size="sm"
                    variant="ghost"
                    title={t("Excluir", "Delete")}
                    onClick={() => void guard(controller.remove(schedule.id))}
                  >
                    <Trash2 className="w-[15px] h-[15px]" />
                  </ForgeButton>
                  <ForgeSwitch
                    showStateText={false}
                    checked={schedule.enabled}
                    onChange={(v) => void guard(controller.setEnabled(schedule.id, v))}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ScheduleEditorModal
        open={editorOpen}
        initial={editing}
        profiles={profiles}
        onClose={() => setEditorOpen(false)}
        onSave={controller.save}
      />
    </ForgeCard>
  );
};
