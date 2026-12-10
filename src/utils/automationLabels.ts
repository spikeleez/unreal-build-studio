import type { PipelineActionMode } from "../types/models";
import type {
  BuildSchedule,
  BuildTrigger,
  QueuePausedReason,
  ScheduleBuildOverrides,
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
    case "mcp":
      return trigger.label ? `MCP · ${trigger.label}` : "MCP";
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

export function scheduleTriggerSummary(
  trigger: ScheduleTrigger,
  t: Translate,
  branchOverride?: string | null
): string {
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
    case "git_commit": {
      const cleanBranch = branchOverride?.trim();
      if (cleanBranch) {
        return t(
          `Novos commits em "${cleanBranch}" (a cada ${trigger.pollMinutes} min)`,
          `New commits on "${cleanBranch}" (every ${trigger.pollMinutes} min)`
        );
      }
      return t(
        `Novos commits na branch do perfil (verifica a cada ${trigger.pollMinutes} min)`,
        `New commits on the profile branch (checks every ${trigger.pollMinutes} min)`
      );
    }
  }
}

export function scheduleOverridesBadges(
  overrides: ScheduleBuildOverrides | undefined,
  t: Translate
): string[] {
  if (!overrides) return [];
  const badges: string[] = [];
  if (overrides.branch?.trim()) {
    badges.push(`branch: ${overrides.branch.trim()}`);
  }
  if (overrides.configuration) {
    badges.push(overrides.configuration);
  }
  if (overrides.cleanBuild === true) {
    badges.push(t("Build limpa", "Clean build"));
  } else if (overrides.cleanBuild === false) {
    badges.push("Incremental");
  }
  if (overrides.createZip === true) {
    badges.push("ZIP");
  } else if (overrides.createZip === false) {
    badges.push(t("Sem ZIP", "No ZIP"));
  }
  if (overrides.steamPreviewOnly === true) {
    badges.push(t("Steam Preview", "Steam Preview"));
  } else if (overrides.steamPreviewOnly === false) {
    badges.push(t("Steam Real", "Steam Live"));
  }
  if (overrides.steamLiveBranch !== undefined && overrides.steamLiveBranch !== null) {
    const sb = overrides.steamLiveBranch.trim();
    badges.push(
      sb
        ? `Steam: ${sb}`
        : t("Steam: sem branch live", "Steam: no live branch")
    );
  }
  if (overrides.onlyIfNewCommits) {
    badges.push(t("Só se houver commit novo", "Only on new commits"));
  }
  return badges;
}

export function formatNextScheduleRun(
  schedule: Pick<BuildSchedule, "enabled" | "trigger" | "updatedAt" | "state">,
  t: Translate,
  now = new Date()
): string {
  if (!schedule.enabled) {
    return t("Agendamento pausado", "Schedule paused");
  }
  const trigger = schedule.trigger;
  if (trigger.kind === "git_commit") {
    return t(
      `Monitorando remoto a cada ${trigger.pollMinutes} min`,
      `Polling remote every ${trigger.pollMinutes} min`
    );
  }
  if (trigger.kind === "interval") {
    const refRaw = schedule.state?.lastTriggeredAt || schedule.updatedAt;
    const refMs = refRaw ? Date.parse(refRaw) : Number.NaN;
    if (Number.isNaN(refMs)) {
      return t(
        `Próxima em até ${trigger.everyMinutes} min`,
        `Next within ${trigger.everyMinutes} min`
      );
    }
    const targetMs = refMs + Math.max(5, trigger.everyMinutes) * 60_000;
    const diffMins = Math.ceil((targetMs - now.getTime()) / 60_000);
    if (diffMins <= 1) {
      return t("Próxima: em instantes", "Next: shortly");
    }
    if (diffMins < 60) {
      return t(`Próxima em ~${diffMins} min`, `Next in ~${diffMins} min`);
    }
    const h = Math.floor(diffMins / 60);
    const m = diffMins % 60;
    return m > 0
      ? t(`Próxima em ~${h}h ${m}m`, `Next in ~${h}h ${m}m`)
      : t(`Próxima em ~${h}h`, `Next in ~${h}h`);
  }

  const parts = trigger.time.split(":");
  const hh = Number.parseInt(parts[0] ?? "", 10);
  const mm = Number.parseInt(parts[1] ?? "", 10);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) {
    return trigger.time;
  }

  for (let offset = 0; offset <= 7; offset += 1) {
    const cand = new Date(now);
    cand.setDate(now.getDate() + offset);
    cand.setHours(hh, mm, 0, 0);
    if (cand.getTime() <= now.getTime()) continue;
    const weekday = cand.getDay();
    if (trigger.weekdays.length > 0 && !trigger.weekdays.includes(weekday)) {
      continue;
    }
    const hhStr = String(hh).padStart(2, "0");
    const mmStr = String(mm).padStart(2, "0");
    if (offset === 0) {
      return t(`Próxima: hoje às ${hhStr}:${mmStr}`, `Next: today at ${hhStr}:${mmStr}`);
    }
    if (offset === 1) {
      return t(`Próxima: amanhã às ${hhStr}:${mmStr}`, `Next: tomorrow at ${hhStr}:${mmStr}`);
    }
    const wd = WEEKDAYS.find((d) => d.value === weekday);
    const wdLabel = wd ? t(wd.pt, wd.en) : "";
    return t(
      `Próxima: ${wdLabel} às ${hhStr}:${mmStr}`,
      `Next: ${wdLabel} at ${hhStr}:${mmStr}`
    );
  }
  return trigger.time;
}
