import React from "react";
import { useI18n } from "../i18n";
import type {
  AutomationConfig,
  BuildProfile,
  EnvironmentVariable,
  HookStage,
  PipelineHook,
} from "../types/models";
import {
  ForgeButton,
  ForgeCard,
  ForgeCheckbox,
  ForgeFieldLabel,
  ForgeSelect,
  ForgeTextField,
} from "./ForgeUI";

export const DEFAULT_AUTOMATION: AutomationConfig = {
  hooks: [],
  environment: [],
  runPreflight: true,
};

const HOOK_STAGES: { id: HookStage; pt: string; en: string }[] = [
  { id: "before_git", pt: "Antes do Git Sync", en: "Before Git sync" },
  { id: "after_git", pt: "Depois do Git Sync", en: "After Git sync" },
  { id: "before_unreal", pt: "Antes da build Unreal", en: "Before Unreal build" },
  { id: "after_unreal", pt: "Depois da build Unreal", en: "After Unreal build" },
  { id: "after_zip", pt: "Depois do ZIP", en: "After ZIP" },
  { id: "before_steam", pt: "Antes do upload Steam", en: "Before Steam upload" },
  { id: "after_steam", pt: "Depois do upload Steam", en: "After Steam upload" },
  { id: "on_success", pt: "Ao concluir com sucesso", en: "On success" },
  { id: "on_failure", pt: "Ao falhar", en: "On failure" },
];

const HOOK_VARIABLES =
  "UBS_PROJECT_DIR, UBS_OUTPUT_DIR, UBS_ZIP_PATH, UBS_VERSION, UBS_BUILD_NUMBER, UBS_BRANCH, UBS_COMMIT, UBS_SHORT_COMMIT, UBS_PLATFORM, UBS_CONFIG, UBS_STEAM_BUILD_ID, UBS_STATUS, UBS_ERROR, UBS_HOOK_STAGE";

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function replaceAt<T>(items: T[], index: number, next: T): T[] {
  return items.map((item, i) => (i === index ? next : item));
}

function removeAt<T>(items: T[], index: number): T[] {
  return items.filter((_, i) => i !== index);
}

const HookEditorRow: React.FC<{
  hook: PipelineHook;
  onChange: (hook: PipelineHook) => void;
  onRemove: () => void;
}> = ({ hook, onChange, onRemove }) => {
  const { t, isEn } = useI18n();
  return (
    <div className="flex flex-col gap-[10px] rounded-[12px] border border-[var(--divider)] p-[14px]">
      <div className="grid grid-cols-1 md:grid-cols-[1fr_220px] gap-[10px]">
        <ForgeFieldLabel label={t("Nome", "Name")}>
          <ForgeTextField
            value={hook.label}
            placeholder={t("Ex.: Assinar executável", "e.g. Sign executable")}
            onChange={(e) => onChange({ ...hook, label: e.target.value })}
          />
        </ForgeFieldLabel>
        <ForgeFieldLabel label={t("Momento", "When")}>
          <ForgeSelect
            value={hook.stage}
            onChange={(e) => onChange({ ...hook, stage: e.target.value as HookStage })}
          >
            {HOOK_STAGES.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {isEn ? stage.en : stage.pt}
              </option>
            ))}
          </ForgeSelect>
        </ForgeFieldLabel>
      </div>
      <ForgeFieldLabel label={t("Comando (cmd.exe)", "Command (cmd.exe)")}>
        <ForgeTextField
          value={hook.command}
          placeholder='signtool sign /a "%UBS_OUTPUT_DIR%\\Windows\\Game.exe"'
          onChange={(e) => onChange({ ...hook, command: e.target.value })}
        />
      </ForgeFieldLabel>
      <ForgeFieldLabel
        label={t("Pasta de trabalho (opcional)", "Working directory (optional)")}
        hint={t(
          "Vazio usa a pasta do projeto. Caminhos relativos partem da pasta do projeto.",
          "Empty uses the project folder. Relative paths start at the project folder."
        )}
      >
        <ForgeTextField
          value={hook.workingDir}
          onChange={(e) => onChange({ ...hook, workingDir: e.target.value })}
        />
      </ForgeFieldLabel>
      <div className="flex flex-wrap items-center justify-between gap-[10px]">
        <div className="flex flex-wrap items-center gap-[16px]">
          <ForgeCheckbox
            checked={hook.enabled}
            onChange={(v) => onChange({ ...hook, enabled: v })}
            label={t("Ativo", "Enabled")}
          />
          <ForgeCheckbox
            checked={hook.continueOnError}
            onChange={(v) => onChange({ ...hook, continueOnError: v })}
            label={t("Continuar se falhar", "Continue on failure")}
          />
        </div>
        <ForgeButton size="sm" variant="danger" onClick={onRemove}>
          {t("Remover", "Remove")}
        </ForgeButton>
      </div>
    </div>
  );
};

const EnvironmentRow: React.FC<{
  variable: EnvironmentVariable;
  onChange: (variable: EnvironmentVariable) => void;
  onRemove: () => void;
}> = ({ variable, onChange, onRemove }) => {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-1 md:grid-cols-[minmax(0,170px)_minmax(0,1fr)_auto_auto] items-center gap-[10px]">
      <ForgeTextField
        value={variable.key}
        placeholder="NOME"
        onChange={(e) => onChange({ ...variable, key: e.target.value.replace(/\s+/g, "_") })}
      />
      <ForgeTextField
        value={variable.value}
        placeholder={t("valor", "value")}
        onChange={(e) => onChange({ ...variable, value: e.target.value })}
      />
      <ForgeCheckbox
        checked={variable.enabled}
        onChange={(v) => onChange({ ...variable, enabled: v })}
      />
      <ForgeButton size="sm" variant="ghost" onClick={onRemove}>
        ✕
      </ForgeButton>
    </div>
  );
};

export const AutomationSettingsCard: React.FC<{
  profile: BuildProfile;
  onChangeProfile: (p: BuildProfile) => void;
}> = ({ profile, onChangeProfile }) => {
  const { t } = useI18n();
  const automation: AutomationConfig = { ...DEFAULT_AUTOMATION, ...profile.automation };

  const patch = (partial: Partial<AutomationConfig>) =>
    onChangeProfile({ ...profile, automation: { ...automation, ...partial } });

  const addHook = () =>
    patch({
      hooks: [
        ...automation.hooks,
        {
          id: newId(),
          enabled: true,
          label: "",
          stage: "after_unreal",
          command: "",
          workingDir: "",
          continueOnError: false,
        },
      ],
    });

  const addVariable = () =>
    patch({
      environment: [...automation.environment, { key: "", value: "", enabled: true }],
    });

  return (
    <ForgeCard className="flex flex-col gap-[16px]">
      <div className="flex flex-col gap-[4px]">
        <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
          {t("Hooks, variáveis e verificação pré-voo", "Hooks, variables and pre-flight")}
        </h2>
        <p className="text-[12px] leading-[16px] text-[var(--label-secondary)]">
          {t(
            "Rode seus próprios comandos em cada etapa da pipeline e defina variáveis de ambiente repassadas ao UAT, ao steamcmd e aos hooks.",
            "Run your own commands at each pipeline stage and define environment variables passed to UAT, steamcmd and hooks."
          )}
        </p>
      </div>

      <ForgeCheckbox
        checked={automation.runPreflight}
        onChange={(v) => patch({ runPreflight: v })}
        label={t(
          "Bloquear a execução quando a verificação pré-voo encontrar erros",
          "Block runs when pre-flight checks find errors"
        )}
      />

      <div className="flex flex-col gap-[10px]">
        <div className="flex items-center justify-between gap-[10px]">
          <h3 className="text-[13px] font-semibold text-[var(--label-primary)]">
            {t("Hooks da pipeline", "Pipeline hooks")}
          </h3>
          <ForgeButton size="sm" onClick={addHook}>
            {t("+ Adicionar hook", "+ Add hook")}
          </ForgeButton>
        </div>
        {automation.hooks.length === 0 ? (
          <p className="text-[12px] text-[var(--label-secondary)]">
            {t("Nenhum hook configurado.", "No hooks configured.")}
          </p>
        ) : (
          automation.hooks.map((hook, index) => (
            <HookEditorRow
              key={hook.id}
              hook={hook}
              onChange={(next) => patch({ hooks: replaceAt(automation.hooks, index, next) })}
              onRemove={() => patch({ hooks: removeAt(automation.hooks, index) })}
            />
          ))
        )}
        <p className="text-[11px] leading-[15px] text-[var(--label-secondary)]">
          {t("Variáveis disponíveis nos hooks: ", "Variables available to hooks: ")}
          <span className="font-mono break-all">{HOOK_VARIABLES}</span>
        </p>
      </div>

      <div className="flex flex-col gap-[10px]">
        <div className="flex items-center justify-between gap-[10px]">
          <h3 className="text-[13px] font-semibold text-[var(--label-primary)]">
            {t("Variáveis de ambiente", "Environment variables")}
          </h3>
          <ForgeButton size="sm" onClick={addVariable}>
            {t("+ Adicionar variável", "+ Add variable")}
          </ForgeButton>
        </div>
        {automation.environment.length === 0 ? (
          <p className="text-[12px] text-[var(--label-secondary)]">
            {t(
              "Nenhuma variável. Exemplo: UE_SDKS_ROOT ou caminhos de ferramentas de assinatura.",
              "No variables. Example: UE_SDKS_ROOT or signing tool paths."
            )}
          </p>
        ) : (
          automation.environment.map((variable, index) => (
            <EnvironmentRow
              key={index}
              variable={variable}
              onChange={(next) =>
                patch({ environment: replaceAt(automation.environment, index, next) })
              }
              onRemove={() => patch({ environment: removeAt(automation.environment, index) })}
            />
          ))
        )}
      </div>
    </ForgeCard>
  );
};
