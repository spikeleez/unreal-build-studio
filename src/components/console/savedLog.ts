import type { LogLineEvent } from "../../types/models";

const LINE_PATTERN = /^\[([^\]]*)\] \[([^\]]*)\] \[(info|warn|error|stage|cmd|success)\] ?(.*)$/;

/** Reads back a log written by `LogSink`. A line without its prefix continues the one before. */
export function parseSavedLog(content: string, runId: string): LogLineEvent[] {
  const lines: LogLineEvent[] = [];
  for (const raw of content.split(/\r?\n/)) {
    const match = LINE_PATTERN.exec(raw);
    if (match) {
      lines.push({
        runId,
        timestamp: match[1],
        stage: match[2],
        level: match[3] as LogLineEvent["level"],
        text: match[4],
      });
    } else if (raw.trim()) {
      const previous = lines[lines.length - 1];
      lines.push({
        runId,
        timestamp: "",
        stage: previous?.stage ?? "",
        level: previous?.level ?? "info",
        text: raw,
      });
    }
  }
  return lines;
}
