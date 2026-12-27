import { useEffect, useMemo, useState } from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useRunLog } from "../../hooks/useRunLog";
import type { BuildHistoryEntry, LogLineEvent } from "../../types/models";
import { parseSavedLog } from "./savedLog";

export interface ConsoleLog {
  lines: readonly LogLineEvent[];
  /** Run of the history whose saved log is shown. Null shows the run in progress. */
  entry: BuildHistoryEntry | null;
  error: string | null;
}

const NO_LINES: readonly LogLineEvent[] = [];

/** Log of the run in progress or, when nothing runs, the saved one of the asked or latest build. */
export function useConsoleLog(historyEntryId: string | undefined): ConsoleLog {
  const { history, isRunning } = useWorkspace();
  const liveLines = useRunLog();
  const [saved, setSaved] = useState<{ path: string; content: string; error: string | null } | null>(
    null
  );

  const entry = historyEntryId
    ? history.find((item) => item.id === historyEntryId) ?? null
    : isRunning
      ? null
      : history.find((item) => item.logFilePath) ?? null;
  const path = entry?.logFilePath ?? "";

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    api
      .readBuildLogFile(path)
      .then((content) => {
        if (!cancelled) setSaved({ path, content, error: null });
      })
      .catch((e) => {
        if (!cancelled) setSaved({ path, content: "", error: String(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  const loaded = saved?.path === path ? saved : null;
  const savedLines = useMemo(
    () => (loaded ? parseSavedLog(loaded.content, path) : NO_LINES),
    [loaded, path]
  );

  return entry
    ? { lines: savedLines, entry, error: loaded?.error ?? null }
    : { lines: liveLines, entry: null, error: null };
}
