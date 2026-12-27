import React, { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink, Loader2 } from "lucide-react";
import type { ReusableSteamAccount, SteamAccountInput } from "../../app/hooks/useSteamSessions";
import { useI18n } from "../../i18n";
import type { SteamSessionStatus } from "../../types/models";
import { formatDateShortDay, formatRelativePtBr } from "../../utils/format";
import { STEAMWORKS_USERS_URL } from "../../utils/steamLinks";
import { BrandIconSteamMono } from "../BrandIcons";
import { ForgeButton, ForgeCallout, ForgeFieldLabel, ForgeTextField } from "../ForgeUI";

const EXPIRY_NOTICE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface SteamAccountSectionProps {
  status: SteamSessionStatus;
  connecting: boolean;
  /** Another run holds steamcmd, so the account cannot be connected now. */
  blocked: boolean;
  error: string | null;
  reusableAccounts: ReusableSteamAccount[];
  onConnect: (account?: SteamAccountInput) => void;
  onReuseAccount: (sourceProfileId: string) => void;
  onCancel: () => void;
}

function expiresSoon(expiresAt: string | null): boolean {
  const expiry = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  return !Number.isNaN(expiry) && expiry - Date.now() < EXPIRY_NOTICE_DAYS * DAY_MS;
}

const SteamAccountForm: React.FC<{
  accountMasked: string;
  blocked: boolean;
  onSubmit: (account: SteamAccountInput) => void;
  onDismiss?: () => void;
}> = ({ accountMasked, blocked, onSubmit, onDismiss }) => {
  const { t } = useI18n();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const canSubmit = !blocked && password !== "" && (username.trim() !== "" || accountMasked !== "");

  return (
    <form
      className="flex flex-col gap-[12px]"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) onSubmit({ username, password });
      }}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
        <ForgeFieldLabel label={t("Usuário da Steam", "Steam username")}>
          <ForgeTextField
            autoComplete="off"
            spellCheck={false}
            aria-label={t("Usuário da Steam", "Steam username")}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={accountMasked}
          />
        </ForgeFieldLabel>
        <ForgeFieldLabel label={t("Senha", "Password")}>
          <ForgeTextField
            type="password"
            autoComplete="off"
            aria-label={t("Senha", "Password")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </ForgeFieldLabel>
      </div>
      <div className="flex flex-wrap items-center gap-[10px]">
        <ForgeButton type="submit" variant="primary" disabled={!canSubmit}>
          {t("Conectar", "Connect")}
        </ForgeButton>
        {onDismiss && (
          <ForgeButton variant="ghost" onClick={onDismiss}>
            {t("Cancelar", "Cancel")}
          </ForgeButton>
        )}
        <span className="text-[12px] leading-[15px] text-[var(--label-secondary)] min-w-0">
          {t(
            "A senha fica no cofre do Windows e só é usada para conectar.",
            "The password stays in the Windows vault and is only used to connect."
          )}
        </span>
      </div>
    </form>
  );
};

const SharedAccountNotice: React.FC = () => {
  const { t } = useI18n();
  return (
    <ForgeCallout tone="yellow" className="flex flex-col items-start gap-[8px]">
      <span>
        {t(
          "Esta conta também está aberta no Steam deste PC. A Steam só aceita um login por conta, então cada envio desconecta você. Uma conta só para builds resolve: dê a ela as permissões Edit App Metadata e Publish App Changes To Steam.",
          "This account is also signed in to Steam on this PC. Steam accepts one sign-in per account, so every upload signs you out. A build-only account solves it: give it the Edit App Metadata and Publish App Changes To Steam permissions."
        )}
      </span>
      <button
        type="button"
        onClick={() => void openUrl(STEAMWORKS_USERS_URL)}
        className="inline-flex items-center gap-[4px] font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
      >
        {t("Criar conta de build no Steamworks", "Create a build account in Steamworks")}
        <ExternalLink className="w-[12px] h-[12px]" />
      </button>
    </ForgeCallout>
  );
};

/** Account that uploads the builds: signed in once, then reused by every upload. */
export const SteamAccountSection: React.FC<SteamAccountSectionProps> = ({
  status,
  connecting,
  blocked,
  error,
  reusableAccounts,
  onConnect,
  onReuseAccount,
  onCancel,
}) => {
  const { t, lang } = useI18n();
  const [changing, setChanging] = useState(false);

  const connected = status.state === "connected";
  const canReconnect = !connected && status.accountMasked !== "" && status.hasPassword && !error;
  const showForm = !connecting && (changing || (!connected && !canReconnect));

  const detail = connecting
    ? t("Conectando…", "Connecting…")
    : !connected
    ? status.state === "expired"
      ? t("A sessão expirou", "The session expired")
      : t("Não conectada neste PC", "Not connected on this PC")
    : expiresSoon(status.expiresAt)
    ? t(
        `Conectada até ${formatDateShortDay(status.expiresAt ?? undefined, lang)}`,
        `Connected until ${formatDateShortDay(status.expiresAt ?? undefined, lang)}`
      )
    : status.verifiedAt
    ? t(
        `Conectada · usada ${formatRelativePtBr(status.verifiedAt, lang)}`,
        `Connected · used ${formatRelativePtBr(status.verifiedAt, lang)}`
      )
    : t("Conectada", "Connected");

  return (
    <div className="flex flex-col gap-[12px]">
      {(status.accountMasked || connecting) && (
        <div className="flex flex-wrap items-center gap-[12px]">
          <span
            className={`h-[36px] w-[36px] rounded-full shrink-0 inline-flex items-center justify-center ${
              connected
                ? "bg-[var(--tint-green)] text-[var(--green)]"
                : "bg-[var(--fill-tertiary)] text-[var(--label-secondary)]"
            }`}
          >
            {connecting ? (
              <Loader2 className="w-[18px] h-[18px] animate-spin" />
            ) : (
              <BrandIconSteamMono className="w-[20px] h-[20px]" />
            )}
          </span>
          <div className="flex-1 min-w-[140px] flex flex-col gap-[2px]">
            <span className="text-[13px] leading-[17px] font-semibold text-[var(--label-primary)] truncate">
              {status.accountMasked}
            </span>
            <span className="text-[12px] leading-[15px] text-[var(--label-secondary)]">{detail}</span>
          </div>
          {connecting ? (
            <ForgeButton onClick={onCancel}>{t("Cancelar", "Cancel")}</ForgeButton>
          ) : (
            <div className="flex items-center gap-[8px] shrink-0">
              {!changing && !showForm && (
                <ForgeButton variant="ghost" onClick={() => setChanging(true)}>
                  {t("Trocar conta", "Change account")}
                </ForgeButton>
              )}
              {canReconnect && !changing && (
                <ForgeButton variant="primary" disabled={blocked} onClick={() => onConnect()}>
                  {t("Conectar", "Connect")}
                </ForgeButton>
              )}
            </div>
          )}
        </div>
      )}

      {error && !connecting && (
        <p role="alert" className="m-0 text-[12px] leading-[16px] text-[var(--red)]">
          {error}
        </p>
      )}

      {showForm && (
        <>
          {reusableAccounts.length > 0 && (
            <div className="flex flex-wrap gap-[8px]">
              {reusableAccounts.map((account) => (
                <ForgeButton
                  key={account.sourceProfileId}
                  className="max-w-full"
                  onClick={() => {
                    setChanging(false);
                    onReuseAccount(account.sourceProfileId);
                  }}
                >
                  <BrandIconSteamMono className="w-[15px] h-[15px] shrink-0" />
                  <span className="truncate">
                    {t(
                      `Usar ${account.accountMasked}, de ${account.projectName}`,
                      `Use ${account.accountMasked}, from ${account.projectName}`
                    )}
                  </span>
                </ForgeButton>
              ))}
            </div>
          )}
          <SteamAccountForm
            accountMasked={status.accountMasked}
            blocked={blocked}
            onSubmit={(account) => {
              setChanging(false);
              onConnect(account);
            }}
            onDismiss={changing ? () => setChanging(false) : undefined}
          />
        </>
      )}

      {blocked && !connected && (
        <p className="m-0 text-[12px] leading-[15px] text-[var(--label-secondary)]">
          {t(
            "Dá para conectar assim que a build atual terminar.",
            "You can connect as soon as the current build finishes."
          )}
        </p>
      )}

      {status.sharedWithClient && !showForm && <SharedAccountNotice />}
    </div>
  );
};
