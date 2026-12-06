import React, { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import { api } from "../api/tauri";
import type { BuildLogSummary, LogIssue } from "../types/models";
import { ForgeButton, ForgeCard, ForgeStatusBadge } from "./ForgeUI";

const COLLAPSED_LIMIT = 6;

const IssueList: React.FC<{
  issues: LogIssue[];
  tone: "red" | "yellow";
  expanded: boolean;
}> = ({ issues, tone, expanded }) => {
  const visible = expanded ? issues : issues.slice(0, COLLAPSED_LIMIT);
  return (
    <div className="flex flex-col gap-[6px]">
      {visible.map((issue) => (
        <div
          key={`${issue.stage}-${issue.text}`}
          className="flex items-start gap-[10px] rounded-[10px] bg-[var(--fill-tertiary)] px-[12px] py-[8px]"
        >
          <ForgeStatusBadge tone={tone} className="shrink-0">
            {issue.stage}
            {issue.occurrences > 1 ? ` ×${issue.occurrences}` : ""}
          </ForgeStatusBadge>
          <span className="font-mono text-[11px] leading-[16px] text-[var(--label-primary)] break-all">
            {issue.text}
          </span>
        </div>
      ))}
    </div>
  );
};

export const BuildLogSummaryCard: React.FC<{ logPath: string }> = ({ logPath }) => {
  const { t } = useI18n();
  const [summary, setSummary] = useState<BuildLogSummary | null>(null);
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [showWarnings, setShowWarnings] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSummary(null);
    if (!logPath.trim()) return;
    api
      .summarizeBuildLog(logPath)
      .then((result) => {
        if (!cancelled) setSummary(result);
      })
      .catch(() => {
        if (!cancelled) setSummary(null);
      });
    return () => {
      cancelled = true;
    };
  }, [logPath]);

  if (!summary || (summary.errorCount === 0 && summary.warningCount === 0)) {
    return null;
  }

  return (
    <ForgeCard className="flex flex-col gap-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-[8px]">
        <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
          {t("Resumo de erros e avisos", "Errors and warnings summary")}
        </h3>
        <div className="flex items-center gap-[8px]">
          <ForgeStatusBadge tone={summary.errorCount > 0 ? "red" : "green"}>
            {t(`${summary.errorCount} erro(s)`, `${summary.errorCount} error(s)`)}
          </ForgeStatusBadge>
          <ForgeStatusBadge tone={summary.warningCount > 0 ? "yellow" : "neutral"}>
            {t(`${summary.warningCount} aviso(s)`, `${summary.warningCount} warning(s)`)}
          </ForgeStatusBadge>
        </div>
      </div>

      {summary.errors.length > 0 && (
        <>
          <IssueList issues={summary.errors} tone="red" expanded={showAllErrors} />
          {summary.errors.length > COLLAPSED_LIMIT && (
            <div>
              <ForgeButton size="sm" variant="ghost" onClick={() => setShowAllErrors((v) => !v)}>
                {showAllErrors
                  ? t("Mostrar menos", "Show less")
                  : t(
                      `Mostrar todos (${summary.errors.length})`,
                      `Show all (${summary.errors.length})`
                    )}
              </ForgeButton>
            </div>
          )}
        </>
      )}

      {summary.warnings.length > 0 && (
        <>
          <div>
            <ForgeButton size="sm" variant="ghost" onClick={() => setShowWarnings((v) => !v)}>
              {showWarnings
                ? t("Ocultar avisos", "Hide warnings")
                : t(
                    `Ver avisos únicos (${summary.warnings.length})`,
                    `View unique warnings (${summary.warnings.length})`
                  )}
            </ForgeButton>
          </div>
          {showWarnings && <IssueList issues={summary.warnings} tone="yellow" expanded />}
        </>
      )}
    </ForgeCard>
  );
};
