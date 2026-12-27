import { tx } from "../../i18n";
import type { AppLanguage, BuildHistoryEntry } from "../../types/models";

export interface HistoryDay {
  key: string;
  label: string;
  entries: BuildHistoryEntry[];
}

const DAY_MS = 86_400_000;

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function dayLabel(date: Date, now: Date, lang: AppLanguage): string {
  const daysAgo = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  if (daysAgo === 0) return tx(lang, "Hoje", "Today");
  if (daysAgo === 1) return tx(lang, "Ontem", "Yesterday");
  return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "pt-BR", {
    day: "numeric",
    month: "long",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).format(date);
}

/** Splits a list already sorted by date into its days. */
export function groupByDay(
  entries: readonly BuildHistoryEntry[],
  lang: AppLanguage,
  now = new Date()
): HistoryDay[] {
  const days: HistoryDay[] = [];
  for (const entry of entries) {
    const date = new Date(entry.startedAt);
    const key = Number.isNaN(date.getTime()) ? entry.startedAt : String(startOfDay(date));
    const current = days[days.length - 1];
    if (current?.key === key) {
      current.entries.push(entry);
    } else {
      const label = Number.isNaN(date.getTime()) ? "" : dayLabel(date, now, lang);
      days.push({ key, label, entries: [entry] });
    }
  }
  return days;
}
