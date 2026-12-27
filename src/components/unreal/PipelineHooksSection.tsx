import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { useI18n } from "../../i18n";
import type {
  AutomationConfig,
  BuildProfile,
  EnvironmentVariable,
  HookStage,
  PipelineHook,
} from "../../types/models";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeButton, ForgeCheckbox, ForgeFieldLabel, ForgeSelect, ForgeTextField } from "../ForgeUI";
import { SurfaceDisclosure, SurfaceSection } from "../surface/ForgeSurface";

const DEFAULT_AUTOMATION: AutomationConfig = {
  hooks: [],
  environment: [],
  runPreflight: true,
};

const HOOK_STAGES: readonly { id: HookStage; pt: string; en: string }[] = [
  { id: "before_git", pt: "Antes de atualizar o Git", en: "Before the Git update" },
  { id: "after_git", pt: "Depois de atualizar o Git", en: "After the Git update" },
  { id: "before_unreal", pt: "Antes da Unreal", en: "Before Unreal" },
  { id: "after_unreal", pt: "Depois da Unreal", en: "After Unreal" },
  { id: "after_zip", pt: "Depois do .zip", en: "After the .zip" },
  { id: "before_steam", pt: "Antes de enviar para a Steam", en: "Before the Steam upload" },
  { id: "after_steam", pt: "Depois de enviar para a Steam", en: "After the Steam upload" },
  { id: "on_success", pt: "Quando der certo", en: "On success" },
  { id: "on_failure", pt: "Quando falhar", en: "On failure" },
];

const HOOK_VARIABLES = [
  "UBS_PROJECT_DIR",
  "UBS_OUTPUT_DIR",
  "UBS_ZIP_PATH",
  "UBS_VERSION",
  "UBS_BUILD_NUMBER",
  "UBS_BRANCH",
  "UBS_COMMIT",
  "UBS_SHORT_COMMIT",
  "UBS_PLATFORM",
  "UBS_CONFIG",
  "UBS_STEAM_BUILD_ID",
  "UBS_STATUS",
  "UBS_ERROR",
  "UBS_HOOK_STAGE",
] as const;

function replaceAt<T>(items: T[], index: number, next: T): T[] {
  return items.map((item, i) => (i === index ? next : item));
}

function removeAt<T>(items: T[], index: number): T[] {
  return items.filter((_, i) => i !== index);
}

const HookEditor: React.FC<{
  hook: PipelineHook;
  onChange: (hook: PipelineHook) => void;
  onRemove: () => void;
}> = ({ hook, onChange, onRemove }) => {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-[10px] rounded-[12px] border border-[var(--divider)] p-[12px]">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
        <ForgeFieldLabel label={t("Nome", "Name")}>
          <ForgeTextField
            aria-label={t("Nome", "Name")}
            value={hook.label}
            placeholder={t("Assinar executável", "Sign executable")}
            onChange={(e) => onChange({ ...hook, label: e.target.value })}
          />
        </ForgeFieldLabel>
        <ForgeFieldLabel label={t("Quando roda", "When it runs")}>
          <ForgeSelect
            aria-label={t("Quando roda", "When it runs")}
            value={hook.stage}
            onChange={(e) => onChange({ ...hook, stage: e.target.value as HookStage })}
          >
            {HOOK_STAGES.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {t(stage.pt, stage.en)}
              </option>
            ))}
          </ForgeSelect>
        </ForgeFieldLabel>
      </div>
      <ForgeFieldLabel label={t("Comando", "Command")}>
        <ForgeTextField
          aria-label={t("Comando", "Command")}
          value={hook.command}
          placeholder={'signtool sign /a "%UBS_OUTPUT_DIR%\\Windows\\Game.exe"'}
          onChange={(e) => onChange({ ...hook, command: e.target.value })}
        />
      </ForgeFieldLabel>
      <ForgeFieldLabel label={t("Pasta de trabalho", "Working folder")}>
        <ForgeTextField
          aria-label={t("Pasta de trabalho", "Working folder")}
          value={hook.workingDir}
          placeholder={t("Pasta do projeto", "Project folder")}
          onChange={(e) => onChange({ ...hook, workingDir: e.target.value })}
        />
      </ForgeFieldLabel>
      <div className="flex flex-wrap items-center gap-x-[16px] gap-y-[8px]">
        <ForgeCheckbox
          checked={hook.enabled}
          onChange={(v) => onChange({ ...hook, enabled: v })}
          label={t("Ativo", "Enabled")}
        />
        <ForgeCheckbox
          checked={hook.continueOnError}
          onChange={(v) => onChange({ ...hook, continueOnError: v })}
          label={t("Continuar a build se falhar", "Keep building if it fails")}
        />
        <span className="ml-auto">
          <ForgeIconButton size="sm" label={t("Remover comando", "Remove command")} onClick={onRemove}>
            <Trash2 className="w-[14px] h-[14px]" />
          </ForgeIconButton>
        </span>
      </div>
    </div>
  );
};

const VariableEditor: React.FC<{
  variable: EnvironmentVariable;
  onChange: (variable: EnvironmentVariable) => void;
  onRemove: () => void;
}> = ({ variable, onChange, onRemove }) => {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-[8px]">
      <ForgeCheckbox
        checked={variable.enabled}
        onChange={(v) => onChange({ ...variable, enabled: v })}
        ariaLabel={t(`Usar ${variable.key || "variável"}`, `Use ${variable.key || "variable"}`)}
      />
      <div className="min-w-0 flex-1 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-[8px]">
        <ForgeTextField
          aria-label={t("Nome da variável", "Variable name")}
          value={variable.key}
          placeholder={t("NOME", "NAME")}
          onChange={(e) => onChange({ ...variable, key: e.target.value.replace(/\s+/g, "_") })}
        />
        <ForgeTextField
          aria-label={t("Valor da variável", "Variable value")}
          value={variable.value}
          placeholder={t("valor", "value")}
          onChange={(e) => onChange({ ...variable, value: e.target.value })}
        />
      </div>
      <ForgeIconButton size="sm" label={t("Remover variável", "Remove variable")} onClick={onRemove}>
        <Trash2 className="w-[14px] h-[14px]" />
      </ForgeIconButton>
    </div>
  );
};

/** Commands of the project that run between the stages, and the variables they receive. */
export const PipelineHooksSection: React.FC<{
  profile: BuildProfile;
  onChangeProfile: (profile: BuildProfile) => void;
}> = ({ profile, onChangeProfile }) => {
  const { t } = useI18n();
  const automation: AutomationConfig = { ...DEFAULT_AUTOMATION, ...profile.automation };
  const { hooks, environment } = automation;
  const total = hooks.length + environment.length;

  const patch = (partial: Partial<AutomationConfig>) =>
    onChangeProfile({ ...profile, automation: { ...automation, ...partial } });

  const addHook = () =>
    patch({
      hooks: [
        ...hooks,
        {
          id: crypto.randomUUID(),
          enabled: true,
          label: "",
          stage: "after_unreal",
          command: "",
          workingDir: "",
          continueOnError: false,
        },
      ],
    });

  return (
    <SurfaceDisclosure
      id="unreal_hooks"
      title={t("Comandos e variáveis", "Commands and variables")}
      summary={total === 0 ? t("Nenhum", "None") : String(total)}
    >
      <ForgeCheckbox
        checked={automation.runPreflight}
        onChange={(v) => patch({ runPreflight: v })}
        label={t(
          "Conferir o projeto antes e não começar se houver erro",
          "Check the project first and do not start on errors"
        )}
      />
      <SurfaceSection
        title={t("Comandos entre as etapas", "Commands between stages")}
        action={
          <ForgeButton size="sm" onClick={addHook}>
            <Plus className="w-[13px] h-[13px]" />
            {t("Comando", "Command")}
          </ForgeButton>
        }
      >
        {hooks.map((hook, index) => (
          <HookEditor
            key={hook.id}
            hook={hook}
            onChange={(next) => patch({ hooks: replaceAt(hooks, index, next) })}
            onRemove={() => patch({ hooks: removeAt(hooks, index) })}
          />
        ))}
        {hooks.length > 0 && (
          <p className="m-0 font-mono-code text-[10.5px] leading-[16px] text-[var(--label-secondary)] break-words">
            {HOOK_VARIABLES.map((name) => `%${name}%`).join("  ")}
          </p>
        )}
      </SurfaceSection>
      <SurfaceSection
        title={t("Variáveis de ambiente", "Environment variables")}
        action={
          <ForgeButton
            size="sm"
            onClick={() =>
              patch({ environment: [...environment, { key: "", value: "", enabled: true }] })
            }
          >
            <Plus className="w-[13px] h-[13px]" />
            {t("Variável", "Variable")}
          </ForgeButton>
        }
      >
        {environment.map((variable, index) => (
          <VariableEditor
            key={index}
            variable={variable}
            onChange={(next) => patch({ environment: replaceAt(environment, index, next) })}
            onRemove={() => patch({ environment: removeAt(environment, index) })}
          />
        ))}
      </SurfaceSection>
    </SurfaceDisclosure>
  );
};
