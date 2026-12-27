import { useMemo } from "react";
import { useRememberedState } from "../../hooks/useRememberedState";
import type { BuildHistoryEntry, BuildStatus } from "../../types/models";

export type HistoryResultFilter = BuildStatus | "all";

export interface HistoryFilter {
  search: string;
  setSearch: (search: string) => void;
  result: HistoryResultFilter;
  setResult: (result: HistoryResultFilter) => void;
  entries: BuildHistoryEntry[];
}

function matchesSearch(entry: BuildHistoryEntry, query: string): boolean {
  return [
    entry.version,
    `#${entry.buildNumber}`,
    entry.profileName,
    entry.configuration,
    entry.gitBranch,
    entry.gitCommit,
    entry.gitCommitSubject,
    entry.author,
  ].some((value) => value.toLowerCase().includes(query));
}

/** `profileId` null lists the builds of every project. */
export function useHistoryFilter(
  history: readonly BuildHistoryEntry[],
  profileId: string | null
): HistoryFilter {
  const [search, setSearch] = useRememberedState("activity.search", "");
  const [result, setResult] = useRememberedState<HistoryResultFilter>("activity.result", "all");

  const entries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return history.filter(
      (entry) =>
        (profileId === null || entry.profileId === profileId) &&
        (result === "all" || entry.status === result) &&
        (!query || matchesSearch(entry, query))
    );
  }, [history, profileId, result, search]);

  return { search, setSearch, result, setResult, entries };
}
