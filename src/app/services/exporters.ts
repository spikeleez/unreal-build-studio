import type { AppLanguage, BuildHistoryEntry, LogLineEvent } from "../../types/models";

const CSV_SEPARATOR = ";";

function quoteCsv(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export function formatLogsAsText(logs: readonly LogLineEvent[]): string {
  return logs
    .map((l) => `[${l.timestamp}] [${l.stage.toUpperCase()}] [${l.level}] ${l.text}`)
    .join("\n");
}

export function formatHistoryAsCsv(history: BuildHistoryEntry[], language: AppLanguage): string {
  const isEn = language === "en";
  const header = [
    "Build",
    isEn ? "Version" : "Versao",
    isEn ? "Profile" : "Perfil",
    isEn ? "Project" : "Projeto",
    "Branch",
    "Commit",
    isEn ? "Author" : "Autor",
    isEn ? "StartedAt" : "Inicio",
    isEn ? "DurationSecs" : "DuracaoSegs",
    "Status",
    "SteamUploaded",
    "SteamBranch",
    "SteamBuildID",
    "OutputPath",
  ].join(CSV_SEPARATOR);

  const rows = history.map((h) =>
    [
      h.buildNumber,
      h.version,
      quoteCsv(h.profileName),
      quoteCsv(h.projectName),
      h.gitBranch,
      h.gitCommit.slice(0, 7),
      quoteCsv(h.author),
      h.startedAt,
      Math.round(h.durationSecs),
      h.status,
      h.steamUploaded ? (isEn ? "Yes" : "Sim") : isEn ? "No" : "Nao",
      h.steamBranch || "",
      h.steamBuildId || "",
      quoteCsv(h.outputPath),
    ].join(CSV_SEPARATOR)
  );

  return [header, ...rows].join("\r\n");
}
