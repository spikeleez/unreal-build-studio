import React, { useCallback, useEffect, useMemo, useState } from "react";
import { GitBranch, RefreshCw } from "lucide-react";
import { useI18n } from "../../i18n";
import { automationApi } from "../../api/automation";
import type { BuildConfiguration, BuildProfile, PipelineActionMode } from "../../types/models";
import type {
  BuildSchedule,
  ScheduleBranchCatalog,
  ScheduleBuildOverrides,
  ScheduleTrigger,
  ScheduleTriggerKind,
} from "../../types/automation";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCheckbox,
  ForgeFieldLabel,
  ForgeModal,
  ForgeRadio,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeTextField,
} from "../ForgeUI";
import {
  formatNextScheduleRun,
  pipelineModeLabel,
  QUEUEABLE_MODES,
  WEEKDAYS,
} from "../../utils/automationLabels";
import { ProfileMultiSelect } from "./ProfileMultiSelect";

const DEFAULT_TRIGGERS: Record<ScheduleTriggerKind, ScheduleTrigger> = {
  daily: { kind: "daily", time: "02:00", weekdays: [] },
  interval: { kind: "interval", everyMinutes: 120 },
  git_commit: { kind: "git_commit", pollMinutes: 5 },
};

const INTERVAL_PRESETS = [
  { mins: 15, pt: "15m", en: "15m" },
  { mins: 30, pt: "30m", en: "30m" },
  { mins: 60, pt: "1h", en: "1h" },
  { mins: 120, pt: "2h", en: "2h" },
  { mins: 360, pt: "6h", en: "6h" },
  { mins: 720, pt: "12h", en: "12h" },
] as const;

const POLL_PRESETS = [1, 5, 10, 15, 30] as const;

const CONFIG_OPTIONS: BuildConfiguration[] = [
  "Development",
  "Shipping",
  "DebugGame",
  "Test",
];

export function createBlankSchedule(profileIds: string[]): BuildSchedule {
  return {
    id: "",
    name: "",
    enabled: true,
    profileIds,
    mode: "full_pipeline",
    trigger: DEFAULT_TRIGGERS.daily,
    overrides: { onlyIfNewCommits: false },
    createdAt: "",
    updatedAt: "",
    state: { lastSeenCommits: {} },
  };
}

const toPositiveInt = (raw: string, fallback: number): number => {
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

type TriState = "profile" | "yes" | "no";

function boolToTri(val: boolean | null | undefined): TriState {
  if (val === true) return "yes";
  if (val === false) return "no";
  return "profile";
}

function triToBool(val: TriState): boolean | null {
  if (val === "yes") return true;
  if (val === "no") return false;
  return null;
}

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
  const [branchCatalog, setBranchCatalog] = useState<ScheduleBranchCatalog | null>(null);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [customBranchInput, setCustomBranchInput] = useState(false);

  useEffect(() => {
    if (open) {
      const base = initial ?? createBlankSchedule([]);
      const ov = base.overrides ?? {};
      setDraft({
        ...base,
        overrides: {
          onlyIfNewCommits: false,
          ...ov,
        },
      });
      setCustomBranchInput(false);
      setError(null);
    }
  }, [open, initial]);

  const loadBranches = useCallback(
    async (profileIds: string[], fetchRemoteRefs: boolean) => {
      if (profileIds.length === 0) {
        setBranchCatalog(null);
        return;
      }
      setLoadingBranches(true);
      try {
        const res = await automationApi.inspectScheduleBranches(
          profileIds,
          fetchRemoteRefs
        );
        setBranchCatalog(res);
      } catch {
        setBranchCatalog(null);
      } finally {
        setLoadingBranches(false);
      }
    },
    []
  );

  const profileIdsKey = draft.profileIds.join("|");
  useEffect(() => {
    if (!open) return;
    void loadBranches(draft.profileIds, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, profileIdsKey, loadBranches]);

  const overrides: ScheduleBuildOverrides = draft.overrides ?? {};
  const branchVal = overrides.branch?.trim() || "";
  const detectedBranches = branchCatalog?.branches ?? [];
  const branchInCatalog =
    branchVal.length > 0 && detectedBranches.includes(branchVal);
  const showCustomBranchField =
    customBranchInput || (branchVal.length > 0 && !branchInCatalog);

  const setTriggerKind = (kind: ScheduleTriggerKind) => {
    if (draft.trigger.kind === kind) return;
    setDraft({ ...draft, trigger: DEFAULT_TRIGGERS[kind] });
  };

  const patchTrigger = (trigger: ScheduleTrigger) => setDraft({ ...draft, trigger });

  const patchOverrides = (partial: Partial<ScheduleBuildOverrides>) =>
    setDraft((prev) => ({
      ...prev,
      overrides: { ...(prev.overrides ?? {}), ...partial },
    }));

  const toggleWeekday = (day: number) => {
    if (draft.trigger.kind !== "daily") return;
    const current = draft.trigger.weekdays;
    const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
    patchTrigger({ ...draft.trigger, weekdays: next.sort((a, b) => a - b) });
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const cleanedBranch = overrides.branch?.trim() || null;
      const cleanedSteamBranch =
        overrides.steamLiveBranch === undefined || overrides.steamLiveBranch === null
          ? null
          : overrides.steamLiveBranch.trim();

      await onSave({
        ...draft,
        overrides: {
          branch: cleanedBranch,
          configuration: overrides.configuration ?? null,
          cleanBuild: overrides.cleanBuild ?? null,
          createZip: overrides.createZip ?? null,
          steamLiveBranch: cleanedSteamBranch,
          steamPreviewOnly: overrides.steamPreviewOnly ?? null,
          onlyIfNewCommits:
            draft.trigger.kind === "git_commit"
              ? false
              : Boolean(overrides.onlyIfNewCommits),
        },
      });
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  const trigger = draft.trigger;
  const showsUnrealBuildOptions =
    draft.mode === "full_pipeline" ||
    draft.mode === "unreal_only" ||
    draft.mode === "compile_cpp";
  const showsZipOption =
    draft.mode === "full_pipeline" || draft.mode === "unreal_only";
  const showsSteamOptions =
    draft.mode === "full_pipeline" || draft.mode === "steam_only";
  const showsBranchOptions = draft.mode !== "zip_only" && draft.mode !== "steam_only";
  const showsCommitGuard =
    (trigger.kind === "daily" || trigger.kind === "interval") && showsBranchOptions;

  const steamLiveMode: "profile" | "none" | "custom" =
    overrides.steamLiveBranch === undefined || overrides.steamLiveBranch === null
      ? "profile"
      : overrides.steamLiveBranch.trim() === ""
      ? "none"
      : "custom";

  const nextRunText = useMemo(() => formatNextScheduleRun(draft, t), [draft, t]);

  const branchSelectValue = showCustomBranchField
    ? "__custom__"
    : branchVal
    ? branchVal
    : "__profile__";

  return (
    <ForgeModal open={open} onClose={onClose} maxWidth="max-w-[680px]">
      <div className="flex flex-wrap items-center justify-between gap-[10px]">
        <h2 className="text-[18px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
          {draft.id ? t("Editar agendamento", "Edit schedule") : t("Novo agendamento", "New schedule")}
        </h2>
        <ForgeStatusBadge tone={draft.enabled ? "accent" : "neutral"}>
          {nextRunText}
        </ForgeStatusBadge>
      </div>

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
        <div className="grid grid-cols-1 md:grid-cols-[150px_1fr] gap-[14px] items-start">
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
            <div className="flex flex-col gap-[8px]">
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
              <div className="flex flex-wrap gap-[6px]">
                <button
                  type="button"
                  onClick={() => patchTrigger({ ...trigger, weekdays: [] })}
                  className="rounded-[6px] bg-[var(--fill-tertiary)] border border-[var(--divider)] px-[8px] py-[2px] text-[10px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] cursor-pointer transition-colors"
                >
                  {t("Todos os dias", "Every day")}
                </button>
                <button
                  type="button"
                  onClick={() => patchTrigger({ ...trigger, weekdays: [1, 2, 3, 4, 5] })}
                  className="rounded-[6px] bg-[var(--fill-tertiary)] border border-[var(--divider)] px-[8px] py-[2px] text-[10px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] cursor-pointer transition-colors"
                >
                  {t("Seg–Sex", "Mon–Fri")}
                </button>
                <button
                  type="button"
                  onClick={() => patchTrigger({ ...trigger, weekdays: [0, 6] })}
                  className="rounded-[6px] bg-[var(--fill-tertiary)] border border-[var(--divider)] px-[8px] py-[2px] text-[10px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] cursor-pointer transition-colors"
                >
                  {t("Fim de semana", "Weekend")}
                </button>
              </div>
            </div>
          </ForgeFieldLabel>
        </div>
      )}

      {trigger.kind === "interval" && (
        <div className="flex flex-col gap-[8px]">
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
          <div className="flex flex-wrap gap-[6px]">
            {INTERVAL_PRESETS.map((p) => {
              const active = trigger.everyMinutes === p.mins;
              return (
                <button
                  key={p.mins}
                  type="button"
                  onClick={() => patchTrigger({ ...trigger, everyMinutes: p.mins })}
                  className={`rounded-[8px] border px-[10px] py-[4px] text-[11px] font-semibold cursor-pointer transition-colors ${
                    active
                      ? "forge-tab-active text-[var(--profile-ink)] border-transparent"
                      : "bg-[var(--fill-tertiary)] border-[var(--divider)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                  }`}
                >
                  {t(p.pt, p.en)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {trigger.kind === "git_commit" && (
        <div className="flex flex-col gap-[10px]">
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
          <div className="flex flex-wrap gap-[6px]">
            {POLL_PRESETS.map((mins) => {
              const active = trigger.pollMinutes === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => patchTrigger({ ...trigger, pollMinutes: mins })}
                  className={`rounded-[8px] border px-[10px] py-[4px] text-[11px] font-semibold cursor-pointer transition-colors ${
                    active
                      ? "forge-tab-active text-[var(--profile-ink)] border-transparent"
                      : "bg-[var(--fill-tertiary)] border-[var(--divider)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                  }`}
                >
                  {mins} min
                </button>
              );
            })}
          </div>
          <ForgeCallout>
            {branchVal
              ? t(
                  `Observa a branch "${branchVal}" no remoto. A primeira verificação registra o commit atual; a build dispara quando chegar um commit novo.`,
                  `Watches branch "${branchVal}" on the remote. The first check records the current commit; a build runs when a new commit arrives.`
                )
              : t(
                  "Observa a branch configurada em cada perfil (Código-fonte). A primeira verificação só registra o commit atual; a build roda quando chegar um commit novo. Perfis fixados em um commit específico são ignorados (a menos que escolha uma branch abaixo).",
                  "Watches the target branch set on each profile (Source code). The first check records the current commit; a build runs when a new commit arrives. Profiles pinned to a specific commit are skipped unless you choose a branch below."
                )}
          </ForgeCallout>
        </div>
      )}

      {/* Build & GitHub Generation Overrides */}
      <div className="flex flex-col gap-[12px] rounded-[12px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[16px]">
        <div className="flex items-center justify-between gap-[10px]">
          <div className="flex flex-col gap-[2px]">
            <span className="inline-flex items-center gap-[6px] text-[13px] leading-[17px] font-semibold text-[var(--label-primary)]">
              <GitBranch className="w-[14px] h-[14px] text-[var(--profile-ink)]" />
              {t("Geração da build e GitHub", "Build generation & GitHub")}
            </span>
            <span className="text-[11px] leading-[14px] text-[var(--label-secondary)]">
              {t(
                "Personalize a branch e as opções desta execução sem alterar o perfil salvo.",
                "Customize the branch and build options for this schedule without modifying the saved profile."
              )}
            </span>
          </div>
          {showsBranchOptions && (
            <ForgeButton
              size="sm"
              disabled={loadingBranches || draft.profileIds.length === 0}
              onClick={() => void loadBranches(draft.profileIds, true)}
            >
              <RefreshCw
                className={`w-[13px] h-[13px] ${loadingBranches ? "animate-spin" : ""}`}
              />
              {t("Atualizar do GitHub", "Refresh from GitHub")}
            </ForgeButton>
          )}
        </div>

        {showsBranchOptions && (
          <div className="flex flex-col gap-[8px]">
            <ForgeFieldLabel
              label={t("Branch do GitHub / Git", "GitHub / Git branch")}
              hint={
                branchCatalog?.githubOwnerRepo
                  ? `GitHub: ${branchCatalog.githubOwnerRepo}${
                      branchCatalog.defaultBranch
                        ? ` · ${t("padrão", "default")}: ${branchCatalog.defaultBranch}`
                        : ""
                    }`
                  : branchCatalog?.profileTargetSummary.length
                  ? branchCatalog.profileTargetSummary.join(" · ")
                  : undefined
              }
            >
              <ForgeSelect
                value={branchSelectValue}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "__profile__") {
                    setCustomBranchInput(false);
                    patchOverrides({ branch: null });
                  } else if (val === "__custom__") {
                    setCustomBranchInput(true);
                    patchOverrides({ branch: branchVal });
                  } else {
                    setCustomBranchInput(false);
                    patchOverrides({ branch: val });
                  }
                }}
              >
                <option value="__profile__">
                  {branchCatalog?.profileTargetSummary.length === 1
                    ? t(
                        `Seguir branch do perfil (${branchCatalog.profileTargetSummary[0]})`,
                        `Follow profile branch (${branchCatalog.profileTargetSummary[0]})`
                      )
                    : t("Seguir branch de cada perfil", "Follow each profile's branch")}
                </option>
                {detectedBranches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                    {branchCatalog?.defaultBranch === b
                      ? ` (${t("padrão", "default")})`
                      : ""}
                  </option>
                ))}
                <option value="__custom__">
                  {t("Outra branch (digitar manualmente)…", "Other branch (type manually)…")}
                </option>
              </ForgeSelect>
            </ForgeFieldLabel>

            {showCustomBranchField && (
              <ForgeTextField
                value={overrides.branch ?? ""}
                placeholder={t("Ex.: release, main, develop, hotfix/1.0", "e.g. release, main, develop")}
                onChange={(e) => patchOverrides({ branch: e.target.value })}
              />
            )}

            {branchCatalog?.warning && (
              <span className="text-[11px] leading-[14px] text-[var(--yellow)]">
                {branchCatalog.warning}
              </span>
            )}
          </div>
        )}

        {(showsUnrealBuildOptions || showsZipOption) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
            {showsUnrealBuildOptions && (
              <ForgeFieldLabel label={t("Configuração Unreal", "Unreal configuration")}>
                <ForgeSelect
                  value={overrides.configuration ?? "__profile__"}
                  onChange={(e) => {
                    const v = e.target.value;
                    patchOverrides({
                      configuration:
                        v === "__profile__" ? null : (v as BuildConfiguration),
                    });
                  }}
                >
                  <option value="__profile__">
                    {t("Seguir configuração do perfil", "Follow profile config")}
                  </option>
                  {CONFIG_OPTIONS.map((cfg) => (
                    <option key={cfg} value={cfg}>
                      {cfg}
                    </option>
                  ))}
                </ForgeSelect>
              </ForgeFieldLabel>
            )}

            {draft.mode !== "compile_cpp" && showsUnrealBuildOptions && (
              <ForgeFieldLabel label={t("Modo de compilação / Cook", "Compile / Cook mode")}>
                <ForgeSelect
                  value={boolToTri(overrides.cleanBuild)}
                  onChange={(e) =>
                    patchOverrides({ cleanBuild: triToBool(e.target.value as TriState) })
                  }
                >
                  <option value="profile">
                    {t("Seguir configuração do perfil", "Follow profile")}
                  </option>
                  <option value="yes">
                    {t("Build limpa (-clean, sem incremental)", "Clean build (-clean)")}
                  </option>
                  <option value="no">
                    {t("Incremental (reutilizar cook)", "Incremental (reuse cook)")}
                  </option>
                </ForgeSelect>
              </ForgeFieldLabel>
            )}

            {showsZipOption && (
              <ForgeFieldLabel label={t("Compactação .zip", ".zip packaging")}>
                <ForgeSelect
                  value={boolToTri(overrides.createZip)}
                  onChange={(e) =>
                    patchOverrides({ createZip: triToBool(e.target.value as TriState) })
                  }
                >
                  <option value="profile">
                    {t("Seguir configuração do perfil", "Follow profile")}
                  </option>
                  <option value="yes">
                    {t("Sempre gerar .zip ao concluir", "Always create .zip")}
                  </option>
                  <option value="no">
                    {t("Não gerar .zip nesta rotina", "Do not create .zip")}
                  </option>
                </ForgeSelect>
              </ForgeFieldLabel>
            )}
          </div>
        )}

        {showsSteamOptions && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
            <ForgeFieldLabel label={t("Envio SteamPipe", "SteamPipe upload")}>
              <ForgeSelect
                value={boolToTri(overrides.steamPreviewOnly)}
                onChange={(e) =>
                  patchOverrides({
                    steamPreviewOnly: triToBool(e.target.value as TriState),
                  })
                }
              >
                <option value="profile">
                  {t("Seguir configuração do perfil", "Follow profile")}
                </option>
                <option value="no">
                  {t("Upload real na Steam", "Real upload to Steam")}
                </option>
                <option value="yes">
                  {t("Simulação (Preview dry-run)", "Preview dry-run only")}
                </option>
              </ForgeSelect>
            </ForgeFieldLabel>

            <ForgeFieldLabel label={t("Branch Steam (SetLive)", "Steam SetLive branch")}>
              <ForgeSelect
                value={steamLiveMode}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "profile") {
                    patchOverrides({ steamLiveBranch: null });
                  } else if (v === "none") {
                    patchOverrides({ steamLiveBranch: "" });
                  } else {
                    patchOverrides({
                      steamLiveBranch: overrides.steamLiveBranch?.trim() || "beta",
                    });
                  }
                }}
              >
                <option value="profile">
                  {t("Seguir branch Steam do perfil", "Follow profile Steam branch")}
                </option>
                <option value="none">
                  {t("Enviar sem ativar branch live", "Upload without setting branch live")}
                </option>
                <option value="custom">
                  {t("Ativar branch específica…", "Set specific Steam branch…")}
                </option>
              </ForgeSelect>
            </ForgeFieldLabel>

            {steamLiveMode === "custom" && (
              <div className="sm:col-span-2">
                <ForgeFieldLabel label={t("Nome da branch Steam", "Steam branch name")}>
                  <ForgeTextField
                    value={overrides.steamLiveBranch ?? ""}
                    placeholder={t("Ex.: nightly, beta, playtest", "e.g. nightly, beta, playtest")}
                    onChange={(e) =>
                      patchOverrides({ steamLiveBranch: e.target.value })
                    }
                  />
                </ForgeFieldLabel>
              </div>
            )}
          </div>
        )}

        {showsCommitGuard && (
          <ForgeCheckbox
            checked={Boolean(overrides.onlyIfNewCommits)}
            onChange={(v) => patchOverrides({ onlyIfNewCommits: v })}
            label={t(
              "Executar somente se houver commit novo na branch desde o último disparo",
              "Run only if there is a new commit on the branch since the last run"
            )}
          />
        )}
      </div>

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
