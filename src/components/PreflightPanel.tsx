import React, { useEffect, useMemo, useState } from "react";
import { useI18n } from "../i18n";
import { api } from "../api/tauri";
import type {
  BuildProfile,
  PipelineActionMode,
  PreflightCheck,
  PreflightReport,
  PreflightStatus,
} from "../types/models";
import { ForgeButton, ForgeStatusBadge } from "./ForgeUI";

const STATUS_TONE: Record<PreflightStatus, "green" | "yellow" | "red"> = {
  ok: "green",
  warn: "yellow",
  error: "red",
};

const STATUS_GLYPH: Record<PreflightStatus, string> = {
  ok: "✓",
  warn: "!",
  error: "✕",
};

const REFRESH_DEBOUNCE_MS = 450;

const PreflightRow: React.FC<{ check: PreflightCheck }> = ({ check }) => (
  <div className="flex items-start gap-[10px]">
    <ForgeStatusBadge tone={STATUS_TONE[check.status]} className="shrink-0">
      {STATUS_GLYPH[check.status]} {check.title}
    </ForgeStatusBadge>
    <span className="text-[12px] leading-[18px] text-[var(--label-secondary)] break-all">
      {check.detail}
    </span>
  </div>
);

export const PreflightPanel: React.FC<{
  profile: BuildProfile;
  mode: PipelineActionMode;
  uploadPath: string | null;
  onReport?: (report: PreflightReport | null) => void;
}> = ({ profile, mode, uploadPath, onReport }) => {
  const { t } = useI18n();
  const [report, setReport] = useState<PreflightReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const profileKey = useMemo(() => {
    const { updatedAt: _ignored, ...rest } = profile;
    return JSON.stringify(rest);
  }, [profile]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const next = await api.runPreflightCheck(profile, mode, uploadPath);
        if (cancelled) return;
        setReport(next);
        setError(null);
        onReport?.(next);
      } catch (e) {
        if (cancelled) return;
        setReport(null);
        setError(String(e));
        onReport?.(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, REFRESH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileKey, mode, uploadPath, refreshToken]);

  const errorCount = report?.checks.filter((c) => c.status === "error").length ?? 0;

  return (
    <div className="flex flex-col gap-[10px]">
      <div className="flex flex-wrap items-center gap-[8px]">
        {report && (
          <ForgeStatusBadge tone={errorCount > 0 ? "red" : report.warningCount > 0 ? "yellow" : "green"}>
            {errorCount > 0
              ? t(`${errorCount} bloqueio(s)`, `${errorCount} blocker(s)`)
              : report.warningCount > 0
              ? t(`${report.warningCount} aviso(s)`, `${report.warningCount} warning(s)`)
              : t("Tudo pronto", "All clear")}
          </ForgeStatusBadge>
        )}
        <ForgeButton
          size="sm"
          variant="ghost"
          disabled={loading}
          onClick={() => setRefreshToken((n) => n + 1)}
        >
          {loading ? t("Verificando…", "Checking…") : t("Verificar novamente", "Check again")}
        </ForgeButton>
      </div>

      {error && (
        <span className="text-[12px] leading-[16px] text-[var(--red)]">{error}</span>
      )}

      {report && (
        <div className="flex flex-col gap-[8px]">
          {report.checks.map((check) => (
            <PreflightRow key={`${check.id}-${check.title}`} check={check} />
          ))}
        </div>
      )}
    </div>
  );
};
