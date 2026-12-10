import React, { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { ForgeButton, ForgeCallout, ForgeModal, ForgeStatusBadge } from "../../components/ForgeUI";
import { mcpApi } from "../../api/mcp";
import { useI18n } from "../../i18n";
import type { McpClientConfigState, McpClientInfo } from "../../types/mcp";
import { MCP_CLIENT_TARGETS, type McpLaunchSpec } from "../../utils/mcpClientConfig";

type Translate = (pt: string, en: string) => string;
type BadgeTone = "green" | "yellow" | "red" | "neutral";

const PREVIEW_CLASS =
  "max-h-[180px] overflow-auto rounded-[8px] bg-[var(--surface-code)] border border-[var(--divider)] p-[12px] font-mono-code text-[11px] leading-[15px] text-[var(--profile-ink)] whitespace-pre-wrap break-all m-0";

function stateBadge(client: McpClientInfo, t: Translate): { tone: BadgeTone; label: string } {
  if (!client.detected) return { tone: "neutral", label: t("Não encontrado", "Not found") };
  const labels: Record<McpClientConfigState, { tone: BadgeTone; label: string }> = {
    configured: { tone: "green", label: t("Configurado", "Configured") },
    outdated: { tone: "yellow", label: t("Desatualizado", "Outdated") },
    missing: { tone: "neutral", label: t("Não configurado", "Not configured") },
    unreadable: { tone: "red", label: t("Arquivo ilegível", "Unreadable file") },
  };
  return labels[client.state];
}

const canInstall = (client: McpClientInfo): boolean =>
  client.detected && (client.state === "missing" || client.state === "outdated");

export const McpClientInstallList: React.FC<{ launch: McpLaunchSpec | null }> = ({ launch }) => {
  const { t } = useI18n();
  const [clients, setClients] = useState<McpClientInfo[]>([]);
  const [pending, setPending] = useState<McpClientInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setClients(await mcpApi.listClients());
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const confirmInstall = async () => {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await mcpApi.installClient(pending.id);
      setClients((current) => current.map((c) => (c.id === updated.id ? updated : c)));
      setPending(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const preview =
    pending && launch ? MCP_CLIENT_TARGETS.find((target) => target.id === pending.id)?.render(launch) ?? "" : "";

  return (
    <div className="flex flex-col gap-[10px]">
      <div className="flex items-center justify-between gap-[12px]">
        <span className="text-[13px] leading-[18px] font-semibold text-[var(--label-primary)]">
          {t("Configurar automaticamente", "Configure automatically")}
        </span>
        <ForgeButton size="sm" variant="ghost" onClick={() => void refresh()}>
          <RefreshCw className="w-[13px] h-[13px]" />
          {t("Detectar", "Detect")}
        </ForgeButton>
      </div>

      {clients.map((client) => {
        const badge = stateBadge(client, t);
        return (
          <div key={client.id} className="flex items-center justify-between gap-[12px] text-[12px] leading-[16px]">
            <span className="flex flex-col min-w-0">
              <span className="flex items-center gap-[8px] min-w-0">
                <span className="text-[var(--label-primary)] font-medium truncate">{client.label}</span>
                <ForgeStatusBadge tone={badge.tone} title={client.problem ?? undefined}>
                  {badge.label}
                </ForgeStatusBadge>
              </span>
              <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] truncate" title={client.configPath}>
                {client.configPath}
              </span>
            </span>
            {canInstall(client) && (
              <ForgeButton size="sm" disabled={!launch} onClick={() => setPending(client)}>
                <Download className="w-[13px] h-[13px]" />
                {client.state === "outdated" ? t("Atualizar", "Update") : t("Configurar", "Configure")}
              </ForgeButton>
            )}
          </div>
        );
      })}

      {error && <ForgeCallout tone="red">{error}</ForgeCallout>}

      <ForgeModal open={pending !== null} onClose={() => !busy && setPending(null)}>
        {pending && (
          <>
            <h2 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
              {t(`Configurar ${pending.label}`, `Configure ${pending.label}`)}
            </h2>
            <p className="text-[13px] leading-[18px] text-[var(--label-secondary)] m-0 break-all">
              {t(
                `A entrada "unreal-build-studio" será gravada em ${pending.configPath}. O resto do arquivo não muda e uma cópia do arquivo atual fica ao lado, com a extensão .ubs-backup.`,
                `The "unreal-build-studio" entry will be written to ${pending.configPath}. The rest of the file is kept and a copy of the current file is saved next to it with the .ubs-backup extension.`
              )}
            </p>
            {preview && <pre className={PREVIEW_CLASS}>{preview}</pre>}
            <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
              {t("Reinicie o cliente para ele carregar o servidor.", "Restart the client so it loads the server.")}
            </p>
            <div className="flex justify-end gap-[10px]">
              <ForgeButton variant="ghost" disabled={busy} onClick={() => setPending(null)}>
                {t("Cancelar", "Cancel")}
              </ForgeButton>
              <ForgeButton variant="primary" disabled={busy} onClick={() => void confirmInstall()}>
                {t("Gravar configuração", "Write configuration")}
              </ForgeButton>
            </div>
          </>
        )}
      </ForgeModal>
    </div>
  );
};
