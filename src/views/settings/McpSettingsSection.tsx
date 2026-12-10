import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, RefreshCw, X } from "lucide-react";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeKeyValue,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeSwitch,
} from "../../components/ForgeUI";
import { mcpApi } from "../../api/mcp";
import { useI18n } from "../../i18n";
import type { McpAuditEntry, McpStatus } from "../../types/mcp";
import { MCP_CLIENT_TARGETS } from "../../utils/mcpClientConfig";
import { McpClientInstallList } from "./McpClientInstallList";

const STATUS_POLL_MS = 4000;
const AUDIT_ROWS = 8;
const COPY_FEEDBACK_MS = 1800;

const CODE_BLOCK_CLASS =
  "max-h-[220px] overflow-auto rounded-[8px] bg-[var(--surface-code)] border border-[var(--divider)] p-[14px] font-mono-code text-[11px] leading-[15px] text-[var(--profile-ink)] whitespace-pre-wrap break-all m-0";

export interface McpTrustedProfile {
  id: string;
  name: string | null;
}

export const McpSettingsSection: React.FC<{
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
  trustedRunProfiles: McpTrustedProfile[];
  onRevokeRunTrust: (profileId: string) => void;
  showServerCard: boolean;
  showClientsCard: boolean;
}> = ({ enabled, onToggle, trustedRunProfiles, onRevokeRunTrust, showServerCard, showClientsCard }) => {
  const { lang, t } = useI18n();
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [audit, setAudit] = useState<McpAuditEntry[]>([]);
  const [clientId, setClientId] = useState<string>(MCP_CLIENT_TARGETS[0].id);
  const [copied, setCopied] = useState(false);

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
  }, [refresh, enabled]);

  const client = MCP_CLIENT_TARGETS.find((c) => c.id === clientId) ?? MCP_CLIENT_TARGETS[0];
  const launchCommand = status?.launchCommand;
  const launchArgs = status?.launchArgs;
  const launch = useMemo(
    () => (launchCommand && launchArgs ? { command: launchCommand, args: launchArgs } : null),
    [launchCommand, launchArgs]
  );
  const snippet = useMemo(() => (launch ? client.render(launch) : ""), [client, launch]);

  const handleCopy = async () => {
    if (!snippet) return;
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    window.setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
  };

  const statusBadge = !enabled ? (
    <ForgeStatusBadge tone="neutral">{t("Desativado", "Disabled")}</ForgeStatusBadge>
  ) : status?.listening ? (
    <ForgeStatusBadge tone="green">{t("Ativo", "Active")}</ForgeStatusBadge>
  ) : (
    <ForgeStatusBadge tone="yellow">{t("Sem conexão", "Not listening")}</ForgeStatusBadge>
  );

  const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString(lang === "en" ? "en-US" : "pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

  return (
    <div className="flex flex-col gap-[16px]">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
        {showServerCard && (
          <ForgeCard className="flex flex-col gap-[14px]">
            <div className="flex items-start justify-between gap-[14px]">
              <div className="flex flex-col gap-[3px] min-w-0">
                <div className="flex items-center gap-[8px]">
                  <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                    {t("Servidor MCP", "MCP server")}
                  </h3>
                  {statusBadge}
                </div>
                <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
                  {t(
                    "Permite que Claude, Codex, Cursor, Gemini e outros clientes MCP consultem e configurem perfis, histórico, logs e saídas deste app.",
                    "Lets Claude, Codex, Cursor, Gemini and other MCP clients inspect and configure this app's profiles, history, logs and outputs."
                  )}
                </p>
              </div>
              <ForgeSwitch checked={enabled} onChange={onToggle} />
            </div>

            <div className="flex flex-col gap-[6px]">
              <ForgeKeyValue
                label={t("Clientes conectados", "Connected clients")}
                value={String(status?.activeSessions ?? 0)}
              />
              <ForgeKeyValue
                label={t("Ferramentas disponíveis", "Available tools")}
                value={String(status?.toolCount ?? 0)}
              />
              <ForgeKeyValue label={t("Canal local", "Local channel")} value={status?.pipeName ?? "—"} />
            </div>

            <ForgeCallout tone="accent">
              {t(
                "O modelo pode ler tudo e editar perfis (cada edição pode ser desfeita). Rodar builds, enviar para a Steam, criar agendamentos, apagar perfis e mudar configurações globais pedem sua aprovação aqui no app. Senhas, tokens e URLs de webhook nunca são enviados.",
                "The model can read everything and edit profiles (every edit can be undone). Running builds, Steam uploads, creating schedules, deleting profiles and changing global settings ask for your approval here in the app. Passwords, tokens and webhook URLs are never sent."
              )}
            </ForgeCallout>
          </ForgeCard>
        )}

        {showClientsCard && (
          <ForgeCard className="flex flex-col gap-[14px]">
            <div className="flex flex-col gap-[3px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                {t("Conectar um cliente", "Connect a client")}
              </h3>
              <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
                {t(
                  "Grave a configuração nos clientes instalados ou copie e cole no cliente. O cliente abre o app na bandeja se ele estiver fechado.",
                  "Write the configuration into installed clients, or copy it into the client. The client starts the app in the tray when it is closed."
                )}
              </p>
            </div>

            <McpClientInstallList launch={launch} />

            <ForgeSelect value={clientId} onChange={(e) => setClientId(e.target.value)}>
              {MCP_CLIENT_TARGETS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </ForgeSelect>

            <span className="text-[12px] leading-[16px] text-[var(--label-secondary)]">
              {t(client.locationPt, client.locationEn)}
            </span>

            <pre className={CODE_BLOCK_CLASS}>{snippet || "…"}</pre>

            <div className="flex items-center gap-[10px]">
              <ForgeButton size="sm" disabled={!snippet} onClick={() => void handleCopy()}>
                {copied ? <Check className="w-[13px] h-[13px]" /> : <Copy className="w-[13px] h-[13px]" />}
                {copied ? t("Copiado", "Copied") : t("Copiar", "Copy")}
              </ForgeButton>
            </div>
          </ForgeCard>
        )}
      </div>

      {showServerCard && (
        <ForgeCard className="flex flex-col gap-[12px]">
          <div className="flex flex-col gap-[3px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
              {t("Builds locais sem confirmação", "Local builds without confirmation")}
            </h3>
            <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
              {t(
                "Perfis marcados com \"Sempre permitir\" na janela de aprovação. Uploads para a Steam continuam pedindo confirmação.",
                "Profiles marked \"Always allow\" in the approval dialog. Steam uploads still ask for confirmation."
              )}
            </p>
          </div>
          {trustedRunProfiles.length === 0 ? (
            <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
              {t("Todas as builds pedem confirmação.", "Every build asks for confirmation.")}
            </p>
          ) : (
            <div className="flex flex-col gap-[6px]">
              {trustedRunProfiles.map((trusted) => (
                <div key={trusted.id} className="flex items-center justify-between gap-[12px] text-[12px] leading-[16px]">
                  <span className="text-[var(--label-primary)] truncate">
                    {trusted.name ?? t("Perfil removido", "Removed profile")}
                  </span>
                  <ForgeButton size="sm" variant="ghost" onClick={() => onRevokeRunTrust(trusted.id)}>
                    <X className="w-[13px] h-[13px]" />
                    {t("Revogar", "Revoke")}
                  </ForgeButton>
                </div>
              ))}
            </div>
          )}
        </ForgeCard>
      )}

      {showServerCard && (
        <ForgeCard className="flex flex-col gap-[12px]">
          <div className="flex items-center justify-between gap-[12px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
              {t("Atividade recente", "Recent activity")}
            </h3>
            <ForgeButton size="sm" variant="ghost" onClick={() => void refresh()}>
              <RefreshCw className="w-[13px] h-[13px]" />
              {t("Atualizar", "Refresh")}
            </ForgeButton>
          </div>
          {audit.length === 0 ? (
            <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
              {t("Nenhuma chamada MCP registrada ainda.", "No MCP calls recorded yet.")}
            </p>
          ) : (
            <div className="flex flex-col gap-[6px]">
              {audit.map((entry) => (
                <div
                  key={`${entry.at}-${entry.tool}`}
                  className="flex items-center justify-between gap-[12px] text-[12px] leading-[16px]"
                >
                  <span className="flex items-center gap-[8px] min-w-0">
                    <ForgeStatusBadge tone={entry.ok ? "green" : "red"}>
                      {entry.ok ? "OK" : t("Erro", "Error")}
                    </ForgeStatusBadge>
                    <span className="font-mono-code text-[var(--label-primary)] truncate">{entry.tool}</span>
                    <span className="text-[var(--label-secondary)] truncate">{entry.client}</span>
                  </span>
                  <span className="text-[var(--label-secondary)] tabular-nums shrink-0">
                    {formatTime(entry.at)} · {entry.durationMs} ms
                  </span>
                </div>
              ))}
              {status && (
                <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] pt-[4px] break-all">
                  {t("Log completo:", "Full log:")} {status.auditLogPath}
                </span>
              )}
            </div>
          )}
        </ForgeCard>
      )}
    </div>
  );
};
