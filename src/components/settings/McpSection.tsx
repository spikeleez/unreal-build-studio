import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Bot, FolderOpen } from "lucide-react";
import { api } from "../../api/tauri";
import { mcpApi } from "../../api/mcp";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { McpAuditEntry, McpStatus } from "../../types/mcp";
import { formatRelativePtBr } from "../../utils/format";
import { getParentDir } from "../../utils/paths";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeButton } from "../ForgeUI";
import { SurfaceDisclosure, SurfaceReveal, SurfaceRow, SurfaceToggleRow } from "../surface/ForgeSurface";
import { McpClientRows } from "./McpClientRows";
import type { SettingsSectionProps } from "./settingsSection";
import { useSettingsEditor } from "./useSettingsEditor";

const STATUS_POLL_MS = 4000;
const AUDIT_ROWS = 5;

/** Open part of the section: it only asks the server for news while it is on screen. */
const McpServerDetails: React.FC = () => {
  const { t, lang } = useI18n();
  const { profiles, showToast } = useWorkspace();
  const { settings, patchSettings } = useSettingsEditor();
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [audit, setAudit] = useState<McpAuditEntry[]>([]);
  const trustedIds = settings.mcp?.trustedRunProfileIds ?? [];

  const refresh = useCallback(async () => {
    try {
      const [nextStatus, nextAudit] = await Promise.all([
        mcpApi.getStatus(),
        mcpApi.listAudit(AUDIT_ROWS),
      ]);
      setStatus(nextStatus);
      setAudit(nextAudit);
    } catch {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), STATUS_POLL_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const launchCommand = status?.launchCommand;
  const launchArgs = status?.launchArgs.join("\n");
  const launch = useMemo(
    () =>
      launchCommand && launchArgs !== undefined
        ? { command: launchCommand, args: launchArgs ? launchArgs.split("\n") : [] }
        : null,
    [launchCommand, launchArgs]
  );

  return (
    <>
      <McpClientRows launch={launch} />
      {trustedIds.map((id) => (
        <SurfaceRow
          key={id}
          label={profiles.find((item) => item.id === id)?.name ?? t("Projeto removido", "Removed project")}
          hint={t("Builda sem pedir sua confirmação.", "Builds without asking you to confirm.")}
        >
          <ForgeButton
            size="sm"
            onClick={() =>
              void patchSettings({
                mcp: {
                  enabled: settings.mcp?.enabled ?? false,
                  trustedRunProfileIds: trustedIds.filter((item) => item !== id),
                },
              })
            }
          >
            {t("Voltar a pedir", "Ask again")}
          </ForgeButton>
        </SurfaceRow>
      ))}
      {audit.length > 0 && (
        <SurfaceRow label={t("Últimos pedidos", "Latest requests")} stacked>
          <ul className="m-0 p-0 list-none w-full flex flex-col gap-[6px]">
            {audit.map((entry) => (
              <li
                key={`${entry.at}-${entry.tool}`}
                title={entry.error ?? undefined}
                className="flex items-center gap-[8px] text-[11.5px] leading-[15px] text-[var(--label-secondary)]"
              >
                <span
                  className={`w-[6px] h-[6px] rounded-full shrink-0 ${
                    entry.ok ? "bg-[var(--green)]" : "bg-[var(--red)]"
                  }`}
                />
                <span className="min-w-0 truncate font-mono-code text-[var(--label-primary)]">
                  {entry.tool}
                </span>
                <span className="min-w-0 flex-1 truncate">{entry.client}</span>
                <span className="shrink-0">{formatRelativePtBr(entry.at, lang)}</span>
              </li>
            ))}
          </ul>
          {status && (
            <ForgeIconButton
              label={t("Abrir a pasta do registro completo", "Open the folder of the full log")}
              onClick={() =>
                void api
                  .openFolderInExplorer(getParentDir(status.auditLogPath))
                  .catch((e) => showToast(String(e)))
              }
            >
              <FolderOpen className="w-[14px] h-[14px]" />
            </ForgeIconButton>
          )}
        </SurfaceRow>
      )}
    </>
  );
};

export const McpSection: React.FC<SettingsSectionProps> = ({ revealed }) => {
  const { t } = useI18n();
  const { settings, patchSettings } = useSettingsEditor();
  const enabled = settings.mcp?.enabled ?? false;

  return (
    <SurfaceDisclosure
      id="settings_mcp"
      title={t("Assistentes de IA (MCP)", "AI assistants (MCP)")}
      summary={enabled ? t("Ligado", "On") : t("Desligado", "Off")}
      icon={<Bot className="w-[15px] h-[15px]" />}
      revealed={revealed}
      flush
    >
      <SurfaceToggleRow
        label={t("Deixar assistentes usarem o app", "Let assistants use the app")}
        hint={t(
          "Eles leem tudo e editam projetos. Builds, envios, agendamentos e exclusões pedem sua aprovação. Senhas e tokens nunca são enviados.",
          "They read everything and edit projects. Builds, uploads, schedules and deletions ask for your approval. Passwords and tokens are never sent."
        )}
        checked={enabled}
        onChange={(v) => void patchSettings({ mcp: { ...settings.mcp, enabled: v } })}
      />
      <SurfaceReveal open={enabled}>
        <McpServerDetails />
      </SurfaceReveal>
    </SurfaceDisclosure>
  );
};
