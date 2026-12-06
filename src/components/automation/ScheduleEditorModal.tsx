import React, { useEffect, useState } from "react";
import { useI18n } from "../../i18n";
import type { BuildProfile, PipelineActionMode } from "../../types/models";
import type {
  BuildSchedule,
  ScheduleTrigger,
  ScheduleTriggerKind,
} from "../../types/automation";
import {
  ForgeButton,
  ForgeCallout,
  ForgeFieldLabel,
  ForgeModal,
  ForgeRadio,
  ForgeSelect,
  ForgeTextField,
} from "../ForgeUI";
import { pipelineModeLabel, QUEUEABLE_MODES, WEEKDAYS } from "../../utils/automationLabels";
import { ProfileMultiSelect } from "./ProfileMultiSelect";

const DEFAULT_TRIGGERS: Record<ScheduleTriggerKind, ScheduleTrigger> = {
  daily: { kind: "daily", time: "02:00", weekdays: [] },
  interval: { kind: "interval", everyMinutes: 120 },
  git_commit: { kind: "git_commit", pollMinutes: 5 },
};

export function createBlankSchedule(profileIds: string[]): BuildSchedule {
  return {
    id: "",
    name: "",
    enabled: true,
    profileIds,
    mode: "full_pipeline",
    trigger: DEFAULT_TRIGGERS.daily,
    createdAt: "",
    updatedAt: "",
    state: { lastSeenCommits: {} },
  };
}

const toPositiveInt = (raw: string, fallback: number): number => {
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const ScheduleEditorModal: React.FC<{
  open: boolean;
  initial: BuildSchedule | null;
  profiles: BuildProfile[];
  onClose: () => void;
  onSave: (schedule: BuildSchedule) => Promise<void>;
}> = ({ open, initial, profiles, onClose, onSave }) => {
  const { t } = useI18n();
  const [draft, setDraft] = useState<BuildSchedule>(() => initial ?? createBlankSchedule([]));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(initial ?? createBlankSchedule([]));
      setError(null);
    }
  }, [open, initial]);

  const setTriggerKind = (kind: ScheduleTriggerKind) => {
    if (draft.trigger.kind === kind) return;
    setDraft({ ...draft, trigger: DEFAULT_TRIGGERS[kind] });
  };

  const patchTrigger = (trigger: ScheduleTrigger) => setDraft({ ...draft, trigger });

  const toggleWeekday = (day: number) => {
    if (draft.trigger.kind !== "daily") return;
    const current = draft.trigger.weekdays;
    const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
    patchTrigger({ ...draft.trigger, weekdays: next.sort((a, b) => a - b) });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  const trigger = draft.trigger;

  return (
    <ForgeModal open={open} onClose={onClose} maxWidth="max-w-[640px]">
      <h2 className="text-[18px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
        {draft.id ? t("Editar agendamento", "Edit schedule") : t("Novo agendamento", "New schedule")}
      </h2>

      <ForgeFieldLabel label={t("Nome", "Name")}>
        <ForgeTextField
          value={draft.name}
          placeholder={t("Ex.: Build noturna", "e.g. Nightly build")}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </ForgeFieldLabel>

      <ForgeFieldLabel
        label={t("Perfis", "Profiles")}
        hint={t(
          "Cada perfil selecionado entra na fila na ordem da lista de perfis.",
          "Each selected profile is queued in profile list order."
        )}
      >
        <ProfileMultiSelect
          profiles={profiles}
          selectedIds={draft.profileIds}
          onChange={(ids) =>
            setDraft({
              ...draft,
              profileIds: profiles.filter((p) => ids.includes(p.id)).map((p) => p.id),
            })
          }
        />
      </ForgeFieldLabel>

      <ForgeFieldLabel label={t("Ação", "Action")}>
        <ForgeSelect
          value={draft.mode}
          onChange={(e) => setDraft({ ...draft, mode: e.target.value as PipelineActionMode })}
        >
          {QUEUEABLE_MODES.map((m) => (
            <option key={m} value={m}>
              {pipelineModeLabel(m, t)}
            </option>
          ))}
        </ForgeSelect>
      </ForgeFieldLabel>

      <ForgeFieldLabel label={t("Quando executar", "When to run")}>
        <div className="flex flex-wrap gap-[18px]">
          <ForgeRadio
            selected={trigger.kind === "daily"}
            onSelect={() => setTriggerKind("daily")}
            label={t("Horário fixo", "Fixed time")}
          />
          <ForgeRadio
            selected={trigger.kind === "interval"}
            onSelect={() => setTriggerKind("interval")}
            label={t("Intervalo", "Interval")}
          />
          <ForgeRadio
            selected={trigger.kind === "git_commit"}
            onSelect={() => setTriggerKind("git_commit")}
            label={t("Novos commits", "New commits")}
          />
        </div>
      </ForgeFieldLabel>

      {trigger.kind === "daily" && (
        <div className="grid grid-cols-1 md:grid-cols-[140px_1fr] gap-[14px] items-start">
          <ForgeFieldLabel label={t("Horário", "Time")}>
            <ForgeTextField
              type="time"
              value={trigger.time}
              onChange={(e) => patchTrigger({ ...trigger, time: e.target.value })}
            />
          </ForgeFieldLabel>
          <ForgeFieldLabel
            label={t("Dias", "Days")}
            hint={t("Nenhum dia marcado = todos os dias.", "No day selected = every day.")}
          >
            <div className="flex flex-wrap gap-[6px]">
              {WEEKDAYS.map((day) => {
                const active = trigger.weekdays.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    onClick={() => toggleWeekday(day.value)}
                    className={`h-[32px] min-w-[44px] rounded-[10px] border px-[8px] text-[12px] font-semibold cursor-pointer transition-colors ${
                      active
                        ? "forge-tab-active text-[var(--profile-ink)] border-transparent"
                        : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--label-primary)] hover:bg-[var(--surface-control-hover)]"
                    }`}
                  >
                    {t(day.pt, day.en)}
                  </button>
                );
              })}
            </div>
          </ForgeFieldLabel>
        </div>
      )}

      {trigger.kind === "interval" && (
        <ForgeFieldLabel
          label={t("Repetir a cada (minutos)", "Repeat every (minutes)")}
          hint={t("Mínimo de 5 minutos.", "Minimum of 5 minutes.")}
        >
          <ForgeTextField
            type="number"
            min={5}
            value={trigger.everyMinutes}
            onChange={(e) =>
              patchTrigger({ ...trigger, everyMinutes: toPositiveInt(e.target.value, 5) })
            }
          />
        </ForgeFieldLabel>
      )}

      {trigger.kind === "git_commit" && (
        <>
          <ForgeFieldLabel
            label={t("Verificar o remoto a cada (minutos)", "Check the remote every (minutes)")}
          >
            <ForgeTextField
              type="number"
              min={1}
              value={trigger.pollMinutes}
              onChange={(e) =>
                patchTrigger({ ...trigger, pollMinutes: toPositiveInt(e.target.value, 1) })
              }
            />
          </ForgeFieldLabel>
          <ForgeCallout>
            {t(
              "Observa a branch alvo configurada em cada perfil (Código-fonte). A primeira verificação só registra o commit atual; a build roda quando chegar um commit novo. Perfis fixados em um commit específico são ignorados.",
              "Watches the target branch set on each profile (Source code). The first check only records the current commit; a build runs when a new commit arrives. Profiles pinned to a specific commit are skipped."
            )}
          </ForgeCallout>
        </>
      )}

      {error && <ForgeCallout tone="red">{error}</ForgeCallout>}

      <div className="flex justify-end gap-[10px]">
        <ForgeButton variant="ghost" onClick={onClose}>
          {t("Cancelar", "Cancel")}
        </ForgeButton>
        <ForgeButton variant="primary" disabled={saving} onClick={() => void handleSave()}>
          {t("Salvar agendamento", "Save schedule")}
        </ForgeButton>
      </div>
    </ForgeModal>
  );
};
