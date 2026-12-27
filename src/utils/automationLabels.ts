import type { Translate } from "../app/types";
import type { BuildProfile, PipelineActionMode } from "../types/models";
import type {
  BuildSchedule,
  BuildTrigger,
  QueuePausedReason,
  ScheduleBuildOverrides,
  ScheduleTrigger,
} from "../types/automation";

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
      return "Build + Steam";
    case "unreal_only":
      return "Build";
    case "git_only":
      return t("Atualizar do Git", "Update from Git");
    case "zip_only":
      return t("Só gerar o ZIP", "ZIP only");
    case "steam_only":
      return t("Só Steam", "Steam only");
    case "compile_cpp":
      return t("Compilar C++", "Compile C++");
    case "generate_project_files":
      return t("Gerar arquivos de projeto", "Generate project files");
    case "steam_login_test":
      return t("Teste de login Steam", "Steam login test");
  }
}

/** Saved sequence that a schedule runs, or its plain action. */
export function scheduleActionLabel(
  schedule: Pick<BuildSchedule, "mode" | "sequenceId" | "profileIds">,
  profiles: readonly BuildProfile[],
  t: Translate
): string {
  if (!schedule.sequenceId) return pipelineModeLabel(schedule.mode, t);
  const owner = profiles.find((profile) => profile.id === schedule.profileIds[0]);
  const sequence = owner?.runConfig?.sequences.find((item) => item.id === schedule.sequenceId);
  return sequence?.name || t("Sequência removida", "Removed sequence");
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
      const weekdays = [...trigger.weekdays].sort().join("");
      if (weekdays === "12345") {
        return t(`Seg a sex às ${trigger.time}`, `Mon to Fri at ${trigger.time}`);
      }
      if (weekdays === "06") {
        return t(`Fim de semana às ${trigger.time}`, `Weekends at ${trigger.time}`);
      }
      const days = WEEKDAYS.filter((d) => trigger.weekdays.includes(d.value))
        .map((d) => t(d.pt, d.en))
        .join(", ");
      return t(`${days} às ${trigger.time}`, `${days} at ${trigger.time}`);
    }
    case "interval":
      return trigger.everyMinutes % 60 === 0
        ? t(`A cada ${trigger.everyMinutes / 60}h`, `Every ${trigger.everyMinutes / 60}h`)
        : t(`A cada ${trigger.everyMinutes} min`, `Every ${trigger.everyMinutes} min`);
    case "git_commit": {
      const cleanBranch = branchOverride?.trim();
      if (cleanBranch) {
        return t(`A cada commit em ${cleanBranch}`, `On every commit to ${cleanBranch}`);
      }
      return t("A cada commit novo", "On every new commit");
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
    badges.push(overrides.branch.trim());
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
    badges.push(t("Simulação", "Dry run"));
  } else if (overrides.steamPreviewOnly === false) {
    badges.push(t("Envio real", "Real upload"));
  }
  if (overrides.steamLiveBranch !== undefined && overrides.steamLiveBranch !== null) {
    const sb = overrides.steamLiveBranch.trim();
    badges.push(
      sb
        ? `Steam: ${sb}`
        : t("Sem ativar branch", "No live branch")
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
    return t("Pausado", "Paused");
  }
  const trigger = schedule.trigger;
  if (trigger.kind === "git_commit") {
    return t("No próximo commit", "On the next commit");
  }
  if (trigger.kind === "interval") {
    const refRaw = schedule.state?.lastTriggeredAt || schedule.updatedAt;
    const refMs = refRaw ? Date.parse(refRaw) : Number.NaN;
    if (Number.isNaN(refMs)) {
      return t(
        `Em até ${trigger.everyMinutes} min`,
        `Within ${trigger.everyMinutes} min`
      );
    }
    const targetMs = refMs + Math.max(5, trigger.everyMinutes) * 60_000;
    const diffMins = Math.ceil((targetMs - now.getTime()) / 60_000);
    if (diffMins <= 1) {
      return t("Em instantes", "Shortly");
    }
    if (diffMins < 60) {
      return t(`Em ${diffMins} min`, `In ${diffMins} min`);
    }
    const h = Math.floor(diffMins / 60);
    const m = diffMins % 60;
    return m > 0
      ? t(`Em ${h}h ${m}m`, `In ${h}h ${m}m`)
      : t(`Em ${h}h`, `In ${h}h`);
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
      return t(`Hoje às ${hhStr}:${mmStr}`, `Today at ${hhStr}:${mmStr}`);
    }
    if (offset === 1) {
      return t(`Amanhã às ${hhStr}:${mmStr}`, `Tomorrow at ${hhStr}:${mmStr}`);
    }
    const wd = WEEKDAYS.find((d) => d.value === weekday);
    const wdLabel = wd ? t(wd.pt, wd.en) : "";
    return t(
      `${wdLabel} às ${hhStr}:${mmStr}`,
      `${wdLabel} at ${hhStr}:${mmStr}`
    );
  }
  return trigger.time;
}
