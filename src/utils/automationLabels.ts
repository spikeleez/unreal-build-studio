import type { PipelineActionMode } from "../types/models";
import type {
  BuildTrigger,
  QueuePausedReason,
  ScheduleTrigger,
} from "../types/automation";

type Translate = (pt: string, en: string) => string;

export const QUEUEABLE_MODES: PipelineActionMode[] = [
  "full_pipeline",
  "unreal_only",
  "git_only",
  "zip_only",
  "steam_only",
  "compile_cpp",
];

export function pipelineModeLabel(mode: PipelineActionMode, t: Translate): string {
  switch (mode) {
    case "full_pipeline":
      return t("Pipeline completa", "Full pipeline");
    case "unreal_only":
      return t("Somente build Unreal", "Unreal build only");
    case "git_only":
      return t("Somente Git Sync", "Git sync only");
    case "zip_only":
      return t("Somente ZIP", "ZIP only");
    case "steam_only":
      return t("Somente upload Steam", "Steam upload only");
    case "compile_cpp":
      return t("Compilar C++", "Compile C++");
    case "generate_project_files":
      return t("Gerar arquivos de projeto", "Generate project files");
    case "steam_login_test":
      return t("Teste de login Steam", "Steam login test");
  }
}

export function buildTriggerLabel(trigger: BuildTrigger | undefined, t: Translate): string {
  if (!trigger) return t("Manual", "Manual");
  switch (trigger.kind) {
    case "manual":
      return t("Manual", "Manual");
    case "queue":
      return t("Fila", "Queue");
    case "schedule":
      return trigger.label
        ? t(`Agendado · ${trigger.label}`, `Scheduled · ${trigger.label}`)
        : t("Agendado", "Scheduled");
    case "git_commit": {
      const sha = trigger.commit ? trigger.commit.slice(0, 7) : "";
      return t(`Novo commit ${sha}`.trim(), `New commit ${sha}`.trim());
    }
  }
}

export function queuePausedReasonLabel(
  reason: QueuePausedReason | null | undefined,
  t: Translate
): string {
  switch (reason) {
    case "failure":
      return t("Pausada após uma build falhar.", "Paused after a build failed.");
    case "cancelled":
      return t("Pausada porque a build atual foi cancelada.", "Paused because the current build was cancelled.");
    case "restored":
      return t(
        "Builds pendentes restauradas da última sessão. Retome quando quiser.",
        "Pending builds restored from the last session. Resume when ready."
      );
    default:
      return t("Fila pausada.", "Queue paused.");
  }
}

export const WEEKDAYS: { value: number; pt: string; en: string }[] = [
  { value: 0, pt: "Dom", en: "Sun" },
  { value: 1, pt: "Seg", en: "Mon" },
  { value: 2, pt: "Ter", en: "Tue" },
  { value: 3, pt: "Qua", en: "Wed" },
  { value: 4, pt: "Qui", en: "Thu" },
  { value: 5, pt: "Sex", en: "Fri" },
  { value: 6, pt: "Sáb", en: "Sat" },
];

export function scheduleTriggerSummary(trigger: ScheduleTrigger, t: Translate): string {
  switch (trigger.kind) {
    case "daily": {
      if (trigger.weekdays.length === 0 || trigger.weekdays.length === 7) {
        return t(`Todos os dias às ${trigger.time}`, `Every day at ${trigger.time}`);
      }
      const days = WEEKDAYS.filter((d) => trigger.weekdays.includes(d.value))
        .map((d) => t(d.pt, d.en))
        .join(", ");
      return t(`${days} às ${trigger.time}`, `${days} at ${trigger.time}`);
    }
    case "interval":
      return t(
        `A cada ${trigger.everyMinutes} min`,
        `Every ${trigger.everyMinutes} min`
      );
    case "git_commit":
      return t(
        `Novos commits na branch do perfil (verifica a cada ${trigger.pollMinutes} min)`,
        `New commits on the profile branch (checks every ${trigger.pollMinutes} min)`
      );
  }
}
