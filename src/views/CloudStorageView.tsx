import React, { useState } from "react";
import {
  CheckCircle2,
  Cloud,
  ExternalLink,
  FolderOpen,
  HardDrive,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "../api/tauri";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeFieldLabel,
  ForgeModal,
  ForgePageHeader,
  ForgeStatusBadge,
  ForgeTextField,
} from "../components/ForgeUI";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import { useI18n } from "../i18n";
import type { CloudAccount, CloudDriveRoot, GlobalSettings } from "../types/models";
import { formatBytes } from "../utils/format";

export interface CloudStorageViewProps {
  settings: GlobalSettings;
  onSettingsUpdated: (next: GlobalSettings) => void;
  onShowToast: (msg: string) => void;
}

export const CloudStorageView: React.FC<CloudStorageViewProps> = ({
  settings,
  onSettingsUpdated,
  onShowToast,
}) => {
  const { t, lang } = useI18n();
  const accounts = settings.cloudAccounts ?? [];

  const [connectOpen, setConnectOpen] = useState(false);
  const [connectMode, setConnectMode] = useState<"oauth" | "service_account">("oauth");
  const [label, setLabel] = useState("");
  const [clientId, setClientId] = useState(settings.googleOauthClientId || "");
  const [clientSecret, setClientSecret] = useState("");
  const [saJson, setSaJson] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [showOauthGuide, setShowOauthGuide] = useState(false);

  const [testingId, setTestingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [drivesByAccount, setDrivesByAccount] = useState<Record<string, CloudDriveRoot[]>>({});
  const [loadingDrivesId, setLoadingDrivesId] = useState<string | null>(null);

  const openConnectModal = (mode: "oauth" | "service_account" = "oauth") => {
    setConnectMode(mode);
    setLabel("");
    setClientId(settings.googleOauthClientId || "");
    setClientSecret("");
    setSaJson("");
    setConnectError(null);
    setConnectOpen(true);
  };

  const handlePickSaJsonFile = async () => {
    const filePath = await api.pickFile(
      t("Selecionar arquivo JSON da Service Account Google", "Select Google Service Account JSON file"),
      [{ name: "JSON", extensions: ["json"] }]
    );
    if (!filePath) return;
    try {
      const content = await api.readTextFile(filePath);
      setSaJson(content);
      setConnectError(null);
    } catch (e) {
      setConnectError(String(e));
    }
  };

  const handleConnectOAuth = async () => {
    setConnecting(true);
    setConnectError(null);
    try {
      const account = await api.connectGoogleDriveOAuth(label, clientId, clientSecret);
      const refreshed = await api.getGlobalSettings();
      onSettingsUpdated(refreshed);
      setConnectOpen(false);
      onShowToast(
        t(
          `Google Drive conectado: ${account.label} (${account.sharedDrivesCount} Drive(s) Compartilhado(s)).`,
          `Google Drive connected: ${account.label} (${account.sharedDrivesCount} Shared Drive(s)).`
        )
      );
    } catch (e) {
      setConnectError(String(e));
    } finally {
      setConnecting(false);
    }
  };

  const handleConnectServiceAccount = async () => {
    setConnecting(true);
    setConnectError(null);
    try {
      const account = await api.connectGoogleDriveServiceAccount(label, saJson);
      const refreshed = await api.getGlobalSettings();
      onSettingsUpdated(refreshed);
      setConnectOpen(false);
      onShowToast(
        t(
          `Service Account conectada: ${account.label} (${account.sharedDrivesCount} Drive(s) Compartilhado(s)).`,
          `Service Account connected: ${account.label} (${account.sharedDrivesCount} Shared Drive(s)).`
        )
      );
    } catch (e) {
      setConnectError(String(e));
    } finally {
      setConnecting(false);
    }
  };

  const handleTestAccount = async (acc: CloudAccount) => {
    setTestingId(acc.id);
    try {
      const updated = await api.testCloudAccount(acc.id);
      const refreshed = await api.getGlobalSettings();
      onSettingsUpdated(refreshed);
      onShowToast(
        t(
          `Conexão OK com ${updated.label} (${updated.sharedDrivesCount} Drive(s) Compartilhado(s)).`,
          `Connection OK for ${updated.label} (${updated.sharedDrivesCount} Shared Drive(s)).`
        )
      );
    } catch (e) {
      onShowToast(String(e));
    } finally {
      setTestingId(null);
    }
  };

  const handleInspectDrives = async (acc: CloudAccount) => {
    if (drivesByAccount[acc.id]) {
      setDrivesByAccount((prev) => {
        const next = { ...prev };
        delete next[acc.id];
        return next;
      });
      return;
    }
    setLoadingDrivesId(acc.id);
    try {
      const list = await api.listCloudDrives(acc.id);
      setDrivesByAccount((prev) => ({ ...prev, [acc.id]: list }));
    } catch (e) {
      onShowToast(String(e));
    } finally {
      setLoadingDrivesId(null);
    }
  };

  const handleRemoveAccount = async (acc: CloudAccount) => {
    setRemovingId(acc.id);
    try {
      const updatedSettings = await api.removeCloudAccount(acc.id);
      onSettingsUpdated(updatedSettings);
      onShowToast(
        t(`Conta "${acc.label}" removida do Cofre DPAPI.`, `Account "${acc.label}" removed from DPAPI vault.`)
      );
    } catch (e) {
      onShowToast(String(e));
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t("WORKSPACE   /   NUVEM", "WORKSPACE   /   CLOUD")}
        rightMeta=""
        actions={
          <ForgeButton variant="primary" onClick={() => openConnectModal("oauth")}>
            <Plus className="w-[15px] h-[15px]" />
            {t("Conectar Google Drive", "Connect Google Drive")}
          </ForgeButton>
        }
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[var(--density-page-px)] pb-[28px]"
        contentClassName="flex flex-col gap-[var(--density-section-gap)] w-full max-w-[1080px] mx-auto"
      >
        {/* Guide card explaining 0 GB personal quota */}
        <ForgeCard highlighted className="flex flex-col gap-[12px]">
          <div className="flex items-start justify-between gap-[14px] flex-wrap">
            <div className="flex items-start gap-[12px] min-w-0 flex-1">
              <span className="h-[38px] w-[38px] rounded-[11px] forge-tab-active flex items-center justify-center text-[var(--profile-ink)] shrink-0">
                <ShieldCheck className="w-[19px] h-[19px]" />
              </span>
              <div className="flex flex-col gap-[4px] min-w-0">
                <h2 className="text-[15.5px] leading-[20px] font-bold text-[var(--label-primary)] m-0">
                  {t(
                    "Envio direto para Google Drive sem gastar sua cota pessoal",
                    "Direct Google Drive uploads without spending your personal quota"
                  )}
                </h2>
                <p className="text-[12.5px] leading-[18px] text-[var(--label-secondary)] m-0">
                  {t(
                    "Sem precisar instalar o Google Drive for Desktop no PC. Todas as credenciais ficam criptografadas no Cofre DPAPI do Windows e nunca vazam ao exportar perfis.",
                    "No Google Drive for Desktop needed. All credentials stay encrypted in Windows DPAPI and are never exported with profiles."
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-[10px]">
            <div className="rounded-[11px] border border-[var(--divider)] bg-[var(--fill-secondary)] p-[12px] flex flex-col gap-[4px]">
              <span className="text-[12px] font-semibold text-[var(--green)]">
                {t("1. Gmail pessoal + Shared Drive", "1. Personal Gmail + Shared Drive")}
              </span>
              <span className="text-[11.5px] leading-[16px] text-[var(--label-secondary)]">
                {t(
                  "Adicione seu Gmail pessoal no Drive Compartilhado (Shared Drive) do Google Workspace da empresa. O upload usa 100% da cota da empresa e 0 GB do seu Drive.",
                  "Add your personal Gmail to the company's Google Workspace Shared Drive. Uploads use 100% company quota and 0 GB of your personal Drive."
                )}
              </span>
            </div>

            <div className="rounded-[11px] border border-[var(--divider)] bg-[var(--fill-secondary)] p-[12px] flex flex-col gap-[4px]">
              <span className="text-[12px] font-semibold text-[var(--profile-ink)]">
                {t("2. Chave da Empresa (Service Account)", "2. Company Key (Service Account)")}
              </span>
              <span className="text-[11.5px] leading-[16px] text-[var(--label-secondary)]">
                {t(
                  "Importe um único JSON de Service Account com acesso ao Shared Drive da empresa. Toda a equipe envia builds sem precisar logar em conta Google pessoal.",
                  "Import a single Service Account JSON with access to the company Shared Drive. The whole team uploads with zero personal Google login."
                )}
              </span>
            </div>

            <div className="rounded-[11px] border border-[var(--divider)] bg-[var(--fill-secondary)] p-[12px] flex flex-col gap-[4px]">
              <span className="text-[12px] font-semibold text-[var(--cyan)]">
                {t("3. Conta Google da Empresa", "3. Company Google Account")}
              </span>
              <span className="text-[11.5px] leading-[16px] text-[var(--label-secondary)]">
                {t(
                  "Se o plano ainda não possui Shared Drives, conecte diretamente a conta Google de armazenamento da empresa aqui — todas as builds sobem na cota dela.",
                  "If your plan does not include Shared Drives yet, connect the company's storage Google account directly here — every build uploads to its quota."
                )}
              </span>
            </div>
          </div>
        </ForgeCard>

        {/* Connected Accounts Section */}
        <div className="flex flex-col gap-[10px]">
          <div className="flex items-center justify-between gap-[12px]">
            <h3 className="text-[14px] font-bold text-[var(--label-primary)] m-0">
              {t(
                `Contas conectadas (${accounts.length})`,
                `Connected accounts (${accounts.length})`
              )}
            </h3>
            <div className="flex items-center gap-[8px]">
              <ForgeButton size="sm" variant="secondary" onClick={() => openConnectModal("service_account")}>
                <KeyRound className="w-[13.5px] h-[13.5px]" />
                {t("Importar Service Account (.json)", "Import Service Account (.json)")}
              </ForgeButton>
            </div>
          </div>

          {accounts.length === 0 ? (
            <ForgeCard className="py-[36px] flex flex-col items-center justify-center text-center gap-[12px]">
              <div className="h-[48px] w-[48px] rounded-[14px] bg-[var(--fill-tertiary)] border border-[var(--divider)] flex items-center justify-center text-[var(--profile-ink)]">
                <Cloud className="w-[22px] h-[22px]" />
              </div>
              <div className="max-w-[460px] flex flex-col gap-[4px]">
                <h4 className="text-[15px] font-bold text-[var(--label-primary)] m-0">
                  {t("Nenhuma conta na nuvem conectada ainda", "No cloud accounts connected yet")}
                </h4>
                <p className="text-[12.5px] leading-[18px] text-[var(--label-secondary)] m-0">
                  {t(
                    "Conecte o Google Drive aqui uma única vez. Depois, em qualquer projeto no Hub (Configurar projeto → Build & Unreal), basta alternar a saída para Google Drive.",
                    "Connect Google Drive here once. Then in any Hub project (Configure project → Build & Unreal), simply switch Output to Google Drive."
                  )}
                </p>
              </div>
              <div className="flex items-center gap-[8px] flex-wrap justify-center pt-[4px]">
                <ForgeButton variant="primary" onClick={() => openConnectModal("oauth")}>
                  <Cloud className="w-[14px] h-[14px]" />
                  {t("Conectar com Google (OAuth)", "Connect with Google (OAuth)")}
                </ForgeButton>
                <ForgeButton variant="secondary" onClick={() => openConnectModal("service_account")}>
                  <KeyRound className="w-[14px] h-[14px]" />
                  {t("Importar Service Account JSON", "Import Service Account JSON")}
                </ForgeButton>
              </div>
            </ForgeCard>
          ) : (
            <div className="flex flex-col gap-[10px]">
              {accounts.map((acc) => {
                const quotaKnown =
                  typeof acc.quotaUsedBytes === "number" &&
                  typeof acc.quotaLimitBytes === "number" &&
                  acc.quotaLimitBytes > 0;
                const quotaPct = quotaKnown
                  ? Math.min(100, Math.round((acc.quotaUsedBytes! / acc.quotaLimitBytes!) * 100))
                  : 0;
                const drives = drivesByAccount[acc.id];

                return (
                  <ForgeCard key={acc.id} className="flex flex-col gap-[12px]">
                    <div className="flex items-center justify-between gap-[12px] flex-wrap">
                      <div className="flex items-center gap-[12px] min-w-0">
                        <span className="h-[38px] w-[38px] rounded-[11px] bg-[var(--profile-tint)] border border-[var(--profile-accent)]/30 flex items-center justify-center text-[var(--profile-ink)] shrink-0">
                          {acc.authKind === "google_service_account" ? (
                            <KeyRound className="w-[18px] h-[18px]" />
                          ) : (
                            <Cloud className="w-[18px] h-[18px]" />
                          )}
                        </span>
                        <div className="flex flex-col gap-[3px] min-w-0">
                          <div className="flex items-center gap-[8px] flex-wrap">
                            <span className="text-[14px] font-bold text-[var(--label-primary)] truncate">
                              {acc.label}
                            </span>
                            <ForgeStatusBadge tone="accent">
                              {acc.authKind === "google_service_account"
                                ? t("Service Account · Cota da Empresa", "Service Account · Org Quota")
                                : "Google Drive · OAuth 2.0"}
                            </ForgeStatusBadge>
                            {acc.sharedDrivesCount > 0 && (
                              <ForgeStatusBadge tone="green">
                                <CheckCircle2 className="w-[11px] h-[11px]" />
                                {t(
                                  `${acc.sharedDrivesCount} Drive(s) Compartilhado(s)`,
                                  `${acc.sharedDrivesCount} Shared Drive(s)`
                                )}
                              </ForgeStatusBadge>
                            )}
                          </div>
                          <span className="text-[12px] text-[var(--label-secondary)] truncate">
                            {acc.email || t("Conta autenticada no Cofre DPAPI", "Authenticated in DPAPI vault")}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-[6px] shrink-0">
                        <ForgeButton
                          size="sm"
                          variant="secondary"
                          disabled={loadingDrivesId === acc.id}
                          onClick={() => void handleInspectDrives(acc)}
                        >
                          {loadingDrivesId === acc.id ? (
                            <Loader2 className="w-[13px] h-[13px] animate-spin" />
                          ) : (
                            <FolderOpen className="w-[13px] h-[13px]" />
                          )}
                          {drives ? t("Ocultar Drives", "Hide Drives") : t("Ver Drives", "View Drives")}
                        </ForgeButton>
                        <ForgeButton
                          size="sm"
                          variant="secondary"
                          disabled={testingId === acc.id}
                          onClick={() => void handleTestAccount(acc)}
                        >
                          <RefreshCw
                            className={`w-[13px] h-[13px] ${testingId === acc.id ? "animate-spin" : ""}`}
                          />
                          {t("Testar", "Test")}
                        </ForgeButton>
                        <ForgeButton
                          size="sm"
                          variant="ghost"
                          disabled={removingId === acc.id}
                          onClick={() => void handleRemoveAccount(acc)}
                          title={t("Remover conta", "Remove account")}
                        >
                          <Trash2 className="w-[14px] h-[14px] text-[var(--red)]" />
                        </ForgeButton>
                      </div>
                    </div>

                    {quotaKnown && (
                      <div className="flex flex-col gap-[5px]">
                        <div className="flex items-center justify-between text-[11.5px] text-[var(--label-secondary)]">
                          <span>{t("Armazenamento desta conta", "Account storage")}</span>
                          <span className="tabular-nums">
                            {formatBytes(acc.quotaUsedBytes!, lang)} / {formatBytes(acc.quotaLimitBytes!, lang)} ({quotaPct}%)
                          </span>
                        </div>
                        <div className="h-[5px] w-full rounded-full bg-[var(--fill-tertiary)] overflow-hidden">
                          <div
                            className="h-full rounded-full forge-progress-gradient"
                            style={{ width: `${quotaPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {drives && (
                      <div className="border-t border-[var(--divider)] pt-[10px] flex flex-col gap-[6px]">
                        <span className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--label-secondary)]">
                          {t("Drives acessíveis por esta conta", "Drives accessible by this account")}
                        </span>
                        {drives.length === 0 ? (
                          <span className="text-[12px] text-[var(--label-secondary)]">
                            {t(
                              "Nenhum Drive Compartilhado encontrado ainda. Adicione o e-mail acima como Gerenciador de Conteúdo no Shared Drive do Google Workspace.",
                              "No Shared Drives found yet. Add the email above as Content Manager in your Google Workspace Shared Drive."
                            )}
                          </span>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-[6px]">
                            {drives.map((d) => (
                              <div
                                key={d.id}
                                className="rounded-[9px] border border-[var(--divider)] bg-[var(--fill-secondary)] px-[10px] py-[8px] flex items-center justify-between gap-[8px]"
                              >
                                <span className="inline-flex items-center gap-[7px] text-[12px] font-medium text-[var(--label-primary)] truncate">
                                  <HardDrive className="w-[13.5px] h-[13.5px] text-[var(--profile-ink)] shrink-0" />
                                  <span className="truncate">{d.name}</span>
                                </span>
                                <ForgeStatusBadge tone={d.isSharedDrive ? "green" : "neutral"}>
                                  {d.isSharedDrive
                                    ? t("Cota da Empresa", "Org Quota")
                                    : t("Conta Local", "Account")}
                                </ForgeStatusBadge>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </ForgeCard>
                );
              })}
            </div>
          )}
        </div>

        {/* Future providers extensibility preview */}
        <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-tertiary)] px-[14px] py-[11px] flex items-center justify-between gap-[12px] flex-wrap text-[12px] text-[var(--label-secondary)]">
          <span>
            {t(
              "Arquitetura preparada para novos provedores de nuvem no futuro (Dropbox, OneDrive/SharePoint e Cloudflare R2 / S3).",
              "Extensible cloud architecture ready for upcoming providers (Dropbox, OneDrive/SharePoint, and Cloudflare R2 / S3)."
            )}
          </span>
          <ForgeStatusBadge tone="neutral">Google Drive API v3</ForgeStatusBadge>
        </div>
      </ElasticScrollArea>

      {/* Connect Google Drive Modal */}
      <ForgeModal
        open={connectOpen}
        onClose={() => !connecting && setConnectOpen(false)}
        maxWidth="max-w-[600px]"
      >
        <div className="flex flex-col gap-[16px]">
          <div className="flex flex-col gap-[4px]">
            <h3 className="text-[16px] font-bold text-[var(--label-primary)] m-0">
              {t("Conectar Google Drive / Workspace", "Connect Google Drive / Workspace")}
            </h3>
            <p className="text-[12.5px] leading-[18px] text-[var(--label-secondary)] m-0">
              {t(
                "Escolha como autenticar. Os tokens ficam protegidos no Cofre DPAPI do Windows.",
                "Choose how to authenticate. Tokens stay encrypted inside the Windows DPAPI vault."
              )}
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-[8px]">
            <button
              type="button"
              onClick={() => {
                setConnectMode("oauth");
                setConnectError(null);
              }}
              className={`rounded-[11px] border px-[12px] py-[10px] text-left flex flex-col gap-[2px] cursor-pointer transition-colors ${
                connectMode === "oauth"
                  ? "forge-tab-active"
                  : "border-[var(--divider)] bg-[var(--fill-secondary)] hover:bg-[var(--fill-hover)]"
              }`}
            >
              <span className="text-[12.5px] font-semibold text-[var(--label-primary)]">
                {t("Login Google (OAuth 2.0)", "Google Sign-In (OAuth 2.0)")}
              </span>
              <span className="text-[11px] text-[var(--label-secondary)]">
                {t("Gmail pessoal + Shared Drive ou Conta da Empresa", "Personal Gmail + Shared Drive or Company Account")}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setConnectMode("service_account");
                setConnectError(null);
              }}
              className={`rounded-[11px] border px-[12px] py-[10px] text-left flex flex-col gap-[2px] cursor-pointer transition-colors ${
                connectMode === "service_account"
                  ? "forge-tab-active"
                  : "border-[var(--divider)] bg-[var(--fill-secondary)] hover:bg-[var(--fill-hover)]"
              }`}
            >
              <span className="text-[12.5px] font-semibold text-[var(--label-primary)]">
                {t("Service Account (.json)", "Service Account (.json)")}
              </span>
              <span className="text-[11px] text-[var(--label-secondary)]">
                {t("Zero login · ideal para Shared Drive do estúdio", "Zero login · ideal for studio Shared Drive")}
              </span>
            </button>
          </div>

          <ForgeFieldLabel label={t("Apelido desta conta no Hub", "Account nickname in Hub")}>
            <ForgeTextField
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={
                connectMode === "oauth"
                  ? t("Ex.: Layoff Workspace ou Drive da Empresa", "E.g. Layoff Workspace or Company Drive")
                  : t("Ex.: Layoff Builds (Service Account)", "E.g. Layoff Builds (Service Account)")
              }
            />
          </ForgeFieldLabel>

          {connectMode === "oauth" ? (
            <div className="flex flex-col gap-[12px]">
              <ForgeFieldLabel
                label="Google OAuth Client ID (Desktop App)"
                hint={t(
                  "Mesmo Client ID do projeto Google Cloud do estúdio — salvo automaticamente para futuras conexões.",
                  "Same Desktop App Client ID from your studio's Google Cloud project — saved automatically."
                )}
              >
                <ForgeTextField
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="1234567890-xxxx.apps.googleusercontent.com"
                />
              </ForgeFieldLabel>

              <ForgeFieldLabel
                label={t("Client Secret (opcional / se exigido pelo Google Cloud)", "Client Secret (optional / if required by Google Cloud)")}
              >
                <ForgeTextField
                  type="password"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder="GOCSPX-..."
                />
              </ForgeFieldLabel>

              <button
                type="button"
                onClick={() => setShowOauthGuide((v) => !v)}
                className="text-left text-[11.5px] font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer bg-transparent border-0 p-0"
              >
                {showOauthGuide
                  ? t("Ocultar passo a passo de 1 minuto ▴", "Hide 1-minute setup guide ▴")
                  : t("Como criar o OAuth Client ID no Google Cloud (1 minuto) ▾", "How to create an OAuth Client ID in Google Cloud (1 min) ▾")}
              </button>

              {showOauthGuide && (
                <ForgeCallout tone="accent" className="flex flex-col gap-[4px]">
                  <span>1. {t("Abra console.cloud.google.com → ative a Google Drive API.", "Open console.cloud.google.com → enable Google Drive API.")}</span>
                  <span>2. {t("Em Credenciais → Criar Credenciais → ID do cliente OAuth → Aplicativo para computador (Desktop).", "In Credentials → Create Credentials → OAuth Client ID → Desktop App.")}</span>
                  <span>3. {t("Na Tela de consentimento, adicione os Gmails da equipe em Usuários de teste (não precisa publicar/verificar!).", "In OAuth Consent Screen, add team Gmails as Test Users (no public Google verification needed!).")}</span>
                </ForgeCallout>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-[10px]">
              <div className="flex items-center justify-between gap-[8px]">
                <span className="text-[12px] font-semibold text-[var(--label-secondary)]">
                  {t("Arquivo JSON da Service Account", "Service Account JSON key")}
                </span>
                <ForgeButton size="sm" variant="secondary" onClick={() => void handlePickSaJsonFile()}>
                  <Upload className="w-[13px] h-[13px]" />
                  {t("Carregar .json…", "Load .json…")}
                </ForgeButton>
              </div>
              <textarea
                rows={5}
                value={saJson}
                onChange={(e) => setSaJson(e.target.value)}
                placeholder={'{\n  "type": "service_account",\n  "client_email": "builds@projeto.iam.gserviceaccount.com",\n  "private_key": "-----BEGIN PRIVATE KEY-----\\n..."\n}'}
                className="w-full rounded-[10px] border border-[var(--border-control)] bg-[var(--surface-input)] p-[10px] text-[12px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-accent)] resize-y forge-terminal-mono"
              />
              <span className="text-[11.5px] text-[var(--label-secondary)]">
                {t(
                  "Adicione o client_email desta Service Account como Gerenciador de Conteúdo no Drive Compartilhado (Shared Drive) do Google Workspace da empresa.",
                  "Add this Service Account's client_email as Content Manager on the company's Google Workspace Shared Drive."
                )}
              </span>
            </div>
          )}

          {connectError && <ForgeCallout tone="red">{connectError}</ForgeCallout>}

          <div className="flex items-center justify-end gap-[8px] pt-[6px] border-t border-[var(--divider)]">
            <ForgeButton variant="secondary" disabled={connecting} onClick={() => setConnectOpen(false)}>
              {t("Cancelar", "Cancel")}
            </ForgeButton>
            {connectMode === "oauth" ? (
              <ForgeButton
                variant="primary"
                disabled={connecting || !clientId.trim()}
                onClick={() => void handleConnectOAuth()}
              >
                {connecting ? (
                  <Loader2 className="w-[14px] h-[14px] animate-spin" />
                ) : (
                  <ExternalLink className="w-[14px] h-[14px]" />
                )}
                {connecting
                  ? t("Aguardando login no navegador…", "Waiting for browser sign-in…")
                  : t("Entrar com Google no Navegador", "Sign in with Google in Browser")}
              </ForgeButton>
            ) : (
              <ForgeButton
                variant="primary"
                disabled={connecting || !saJson.trim()}
                onClick={() => void handleConnectServiceAccount()}
              >
                {connecting ? (
                  <Loader2 className="w-[14px] h-[14px] animate-spin" />
                ) : (
                  <ShieldCheck className="w-[14px] h-[14px]" />
                )}
                {connecting
                  ? t("Validando chave…", "Validating key…")
                  : t("Validar e Salvar no Cofre", "Validate & Save to Vault")}
              </ForgeButton>
            )}
          </div>
        </div>
      </ForgeModal>
    </div>
  );
};
