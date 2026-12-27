import React, { useCallback, useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { mcpApi } from "../../api/mcp";
import { useI18n } from "../../i18n";
import type { McpClientInfo } from "../../types/mcp";
import { MCP_CLIENT_TARGETS, type McpLaunchSpec } from "../../utils/mcpClientConfig";
import { ForgeButton, ForgeCallout, ForgeConfirmDialog, ForgeSelect } from "../ForgeUI";
import { SurfaceRow } from "../surface/ForgeSurface";

const COPY_FEEDBACK_MS = 1800;

/** Copies the configuration of a client the app cannot write to by itself. */
const ManualClientRow: React.FC<{ launch: McpLaunchSpec | null }> = ({ launch }) => {
  const { t } = useI18n();
  const [targetId, setTargetId] = useState(MCP_CLIENT_TARGETS[0].id);
  const [copied, setCopied] = useState(false);
  const target = MCP_CLIENT_TARGETS.find((item) => item.id === targetId) ?? MCP_CLIENT_TARGETS[0];

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    if (!launch) return;
    await navigator.clipboard.writeText(target.render(launch));
    setCopied(true);
  };

  return (
    <SurfaceRow
      label={t("Configurar à mão", "Set up by hand")}
      hint={t(target.locationPt, target.locationEn)}
    >
      <ForgeSelect
        aria-label={t("Assistente", "Assistant")}
        value={target.id}
        onChange={(e) => {
          setTargetId(e.target.value);
          setCopied(false);
        }}
      >
        {MCP_CLIENT_TARGETS.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </ForgeSelect>
      <ForgeButton size="sm" disabled={!launch} onClick={() => void copy()}>
        {copied ? <Check className="w-[13px] h-[13px]" /> : <Copy className="w-[13px] h-[13px]" />}
        {copied ? t("Copiado", "Copied") : t("Copiar", "Copy")}
      </ForgeButton>
    </SurfaceRow>
  );
};

export const McpClientRows: React.FC<{ launch: McpLaunchSpec | null }> = ({ launch }) => {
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

  const install = async (client: McpClientInfo) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await mcpApi.installClient(client.id);
      setClients((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  const describe = (client: McpClientInfo): string => {
    switch (client.state) {
      case "configured":
        return t("Conectado", "Connected");
      case "outdated":
        return t("Aponta para uma versão antiga do app", "Points to an old version of the app");
      case "unreadable":
        return client.problem ?? t("Não consegui ler o arquivo dele", "Its file could not be read");
      case "missing":
        return t("Instalado neste PC", "Installed on this PC");
    }
  };

  return (
    <>
      {clients
        .filter((client) => client.detected)
        .map((client) => (
          <SurfaceRow key={client.id} label={client.label} hint={describe(client)}>
            {(client.state === "missing" || client.state === "outdated") && (
              <ForgeButton size="sm" disabled={busy} onClick={() => setPending(client)}>
                {client.state === "outdated" ? t("Atualizar", "Update") : t("Conectar", "Connect")}
              </ForgeButton>
            )}
          </SurfaceRow>
        ))}
      <ManualClientRow launch={launch} />
      {error && (
        <div className="p-[12px]">
          <ForgeCallout tone="red">{error}</ForgeCallout>
        </div>
      )}
      <ForgeConfirmDialog
        open={pending !== null}
        tone="primary"
        busy={busy}
        title={t(`Conectar ${pending?.label ?? ""}?`, `Connect ${pending?.label ?? ""}?`)}
        message={t(
          `O app grava só a entrada dele em ${pending?.configPath ?? ""} e guarda uma cópia do arquivo ao lado. Depois, reinicie o ${pending?.label ?? ""}.`,
          `The app writes only its own entry to ${pending?.configPath ?? ""} and keeps a copy of the file next to it. Then restart ${pending?.label ?? ""}.`
        )}
        confirmLabel={t("Conectar", "Connect")}
        cancelLabel={t("Cancelar", "Cancel")}
        onConfirm={() => pending && void install(pending)}
        onCancel={() => setPending(null)}
      />
    </>
  );
};
