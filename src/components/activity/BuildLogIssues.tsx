import React, { useEffect, useState } from "react";
import { api } from "../../api/tauri";
import { useI18n } from "../../i18n";
import type { BuildLogSummary, LogIssue } from "../../types/models";

const COLLAPSED_ERRORS = 4;

const LINK_CLASS =
  "self-start rounded-[5px] text-[11.5px] leading-[15px] font-medium text-[var(--label-secondary)] hover:text-[var(--label-primary)] cursor-pointer transition-colors";

const IssueList: React.FC<{ issues: readonly LogIssue[]; className: string }> = ({
  issues,
  className,
}) => (
  <ul className="m-0 p-0 list-none flex flex-col gap-[6px]">
    {issues.map((issue) => (
      <li
        key={`${issue.stage}-${issue.text}`}
        className={`forge-terminal-mono text-[11px] leading-[16px] [overflow-wrap:anywhere] ${className}`}
      >
        {issue.text}
        {issue.occurrences > 1 && (
          <span className="text-[var(--label-secondary)]"> ×{issue.occurrences}</span>
        )}
      </li>
    ))}
  </ul>
);

/** Errors and warnings found in the log of a run. Draws nothing for a clean log. */
export const BuildLogIssues: React.FC<{ logPath: string }> = ({ logPath }) => {
  const { t } = useI18n();
  const [summary, setSummary] = useState<BuildLogSummary | null>(null);
  const [allErrors, setAllErrors] = useState(false);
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
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [logPath]);

  if (!summary || (summary.errors.length === 0 && summary.warnings.length === 0)) return null;

  const errors = allErrors ? summary.errors : summary.errors.slice(0, COLLAPSED_ERRORS);
  const hiddenErrors = summary.errors.length - errors.length;

  return (
    <div className="rounded-[10px] border border-[var(--divider)] bg-[var(--surface-code)] px-[12px] py-[10px] flex flex-col gap-[8px]">
      {errors.length > 0 && <IssueList issues={errors} className="text-[var(--red)]" />}
      {hiddenErrors > 0 && (
        <button type="button" onClick={() => setAllErrors(true)} className={LINK_CLASS}>
          {t(`Mais ${hiddenErrors} erros`, `${hiddenErrors} more errors`)}
        </button>
      )}
      {summary.warnings.length > 0 && (
        <button
          type="button"
          aria-expanded={showWarnings}
          onClick={() => setShowWarnings((prev) => !prev)}
          className={LINK_CLASS}
        >
          {showWarnings
            ? t("Ocultar avisos", "Hide warnings")
            : summary.warningCount === 1
              ? t("Ver 1 aviso", "View 1 warning")
              : t(`Ver ${summary.warningCount} avisos`, `View ${summary.warningCount} warnings`)}
        </button>
      )}
      {showWarnings && <IssueList issues={summary.warnings} className="text-[var(--yellow)]" />}
    </div>
  );
};
