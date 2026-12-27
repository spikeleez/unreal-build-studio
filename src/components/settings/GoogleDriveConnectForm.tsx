import React, { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink, FileKey, Loader2 } from "lucide-react";
import { api } from "../../api/tauri";
import { useI18n } from "../../i18n";
import type { CloudAccount } from "../../types/models";
import { ForgeSegmentedControl, type ForgeSegmentedOption } from "../ForgeSegmentedControl";
import { ForgeButton, ForgeCallout, ForgeFieldLabel, ForgeTextField } from "../ForgeUI";

type ConnectMethod = "oauth" | "service_account";

const GOOGLE_CREDENTIALS_URL = "https://console.cloud.google.com/apis/credentials";

export const GoogleDriveConnectForm: React.FC<{
  savedClientId: string;
  onConnect: (request: () => Promise<CloudAccount>) => Promise<void>;
  /** Missing when there is no account yet, because then the form is all there is to show. */
  onCancel?: () => void;
  onConnected: () => void;
}> = ({ savedClientId, onConnect, onCancel, onConnected }) => {
  const { t } = useI18n();
  const [method, setMethod] = useState<ConnectMethod>("oauth");
  const [label, setLabel] = useState("");
  const [clientId, setClientId] = useState(savedClientId);
  const [clientSecret, setClientSecret] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const methods: readonly ForgeSegmentedOption<ConnectMethod>[] = [
    { id: "oauth", label: t("Entrar com Google", "Sign in with Google") },
    { id: "service_account", label: t("Chave da empresa (.json)", "Company key (.json)") },
  ];

  const connect = async (request: () => Promise<CloudAccount>) => {
    setConnecting(true);
    setError(null);
    try {
      await onConnect(request);
      onConnected();
    } catch (e) {
      setError(String(e));
    } finally {
      setConnecting(false);
    }
  };

  const connectWithKeyFile = async () => {
    const path = await api.pickFile(t("Escolher a chave .json", "Pick the .json key"), [
      { name: "JSON", extensions: ["json"] },
    ]);
    if (!path) return;
    await connect(async () =>
      api.connectGoogleDriveServiceAccount(label.trim(), await api.readTextFile(path))
    );
  };

  return (
    <div className="px-[14px] py-[14px] flex flex-col gap-[14px]">
      <ForgeSegmentedControl
        layoutId="settings-drive-method"
        label={t("Como conectar", "How to connect")}
        options={methods}
        value={method}
        onChange={(next) => {
          setMethod(next);
          setError(null);
        }}
      />
      <ForgeFieldLabel label={t("Nome da conta (opcional)", "Account name (optional)")}>
        <ForgeTextField
          aria-label={t("Nome da conta", "Account name")}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={t("Drive do estúdio", "Studio Drive")}
        />
      </ForgeFieldLabel>
      {method === "oauth" ? (
        <>
          <ForgeFieldLabel
            label="Client ID"
            hint={t(
              "No Google Cloud: ative a API do Drive, crie um ID do cliente OAuth do tipo App para computador e adicione seu Gmail em Usuários de teste.",
              "On Google Cloud: enable the Drive API, create an OAuth client ID of type Desktop app and add your Gmail to Test users."
            )}
          >
            <ForgeTextField
              aria-label="Client ID"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="1234567890-xxxx.apps.googleusercontent.com"
              actionLabel={t("Abrir Google Cloud", "Open Google Cloud")}
              onAction={() => void openUrl(GOOGLE_CREDENTIALS_URL)}
            />
          </ForgeFieldLabel>
          <ForgeFieldLabel label="Client Secret">
            <ForgeTextField
              type="password"
              autoComplete="off"
              aria-label="Client Secret"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder="GOCSPX-..."
            />
          </ForgeFieldLabel>
        </>
      ) : (
        <p className="m-0 text-[12px] leading-[17px] text-[var(--label-secondary)]">
          {t(
            "O time envia sem ninguém entrar com a própria conta. No Drive compartilhado, adicione o client_email da chave como Administrador de conteúdo.",
            "The team uploads without anyone signing in. On the shared drive, add the client_email of the key as Content manager."
          )}
        </p>
      )}
      {error && <ForgeCallout tone="red">{error}</ForgeCallout>}
      <div className="flex items-center justify-end gap-[8px]">
        {onCancel && (
          <ForgeButton variant="ghost" disabled={connecting} onClick={onCancel}>
            {t("Cancelar", "Cancel")}
          </ForgeButton>
        )}
        {method === "oauth" ? (
          <ForgeButton
            variant="primary"
            disabled={connecting || !clientId.trim()}
            onClick={() =>
              void connect(() =>
                api.connectGoogleDriveOAuth(label.trim(), clientId.trim(), clientSecret.trim())
              )
            }
          >
            {connecting ? (
              <Loader2 className="w-[14px] h-[14px] animate-spin" />
            ) : (
              <ExternalLink className="w-[14px] h-[14px]" />
            )}
            {connecting
              ? t("Termine no navegador…", "Finish in the browser…")
              : t("Entrar com Google", "Sign in with Google")}
          </ForgeButton>
        ) : (
          <ForgeButton
            variant="primary"
            disabled={connecting}
            onClick={() => void connectWithKeyFile()}
          >
            {connecting ? (
              <Loader2 className="w-[14px] h-[14px] animate-spin" />
            ) : (
              <FileKey className="w-[14px] h-[14px]" />
            )}
            {connecting ? t("Conferindo a chave…", "Checking the key…") : t("Escolher a chave…", "Pick the key…")}
          </ForgeButton>
        )}
      </div>
    </div>
  );
};
