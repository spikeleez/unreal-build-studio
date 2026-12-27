import React, { useState } from "react";
import { KeyRound, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { CloudAccount } from "../../types/models";
import { formatBytes } from "../../utils/format";
import { countOf } from "../../utils/plural";
import { BrandIconDrive } from "../BrandIcons";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeConfirmDialog } from "../ForgeUI";
import { SurfaceDisclosure } from "../surface/ForgeSurface";
import { GithubTokenRow } from "./GithubTokenRow";
import { GoogleDriveConnectForm } from "./GoogleDriveConnectForm";
import type { SettingsSectionProps } from "./settingsSection";
import { useCloudAccounts } from "./useCloudAccounts";

const CloudAccountRow: React.FC<{
  account: CloudAccount;
  busy: boolean;
  onVerify: () => void;
  onRemove: () => void;
}> = ({ account, busy, onVerify, onRemove }) => {
  const { t, lang } = useI18n();
  const details = [
    account.email,
    account.quotaUsedBytes && account.quotaLimitBytes
      ? t(
          `${formatBytes(account.quotaUsedBytes, lang)} de ${formatBytes(account.quotaLimitBytes, lang)}`,
          `${formatBytes(account.quotaUsedBytes, lang)} of ${formatBytes(account.quotaLimitBytes, lang)}`
        )
      : "",
    account.sharedDrivesCount > 0
      ? t(
          countOf(account.sharedDrivesCount, "drive compartilhado", "drives compartilhados"),
          countOf(account.sharedDrivesCount, "shared drive", "shared drives")
        )
      : "",
  ].filter(Boolean);

  return (
    <div className="px-[14px] py-[10px] flex items-center gap-[12px]">
      <BrandIconDrive className="w-[18px] h-[18px] shrink-0" />
      <div className="min-w-0 flex-1 flex flex-col gap-[2px]">
        <span className="truncate text-[12.5px] leading-[16px] font-medium text-[var(--label-primary)]">
          {account.label}
        </span>
        <span className="text-[11.5px] leading-[15px] text-[var(--label-secondary)] [overflow-wrap:anywhere]">
          {details.join(" · ")}
        </span>
      </div>
      <ForgeIconButton
        label={t(`Testar ${account.label}`, `Test ${account.label}`)}
        disabled={busy}
        onClick={onVerify}
      >
        {busy ? (
          <Loader2 className="w-[14px] h-[14px] animate-spin" />
        ) : (
          <RefreshCw className="w-[14px] h-[14px]" />
        )}
      </ForgeIconButton>
      <ForgeIconButton
        label={t(`Remover ${account.label}`, `Remove ${account.label}`)}
        disabled={busy}
        onClick={onRemove}
      >
        <Trash2 className="w-[14px] h-[14px]" />
      </ForgeIconButton>
    </div>
  );
};

export const AccountsSection: React.FC<SettingsSectionProps> = ({ revealed }) => {
  const { t } = useI18n();
  const { settings } = useWorkspace();
  const { accounts, busyId, connect, remove, verify } = useCloudAccounts();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<CloudAccount | null>(null);
  const showForm = adding || accounts.length === 0;

  return (
    <SurfaceDisclosure
      id="settings_accounts"
      title={t("Google Drive e GitHub", "Google Drive and GitHub")}
      summary={
        accounts.length > 0
          ? accounts.map((account) => account.label).join(", ")
          : t("Nenhum Drive conectado", "No Drive connected")
      }
      icon={<KeyRound className="w-[15px] h-[15px]" />}
      revealed={revealed}
      flush
    >
      {accounts.map((account) => (
        <CloudAccountRow
          key={account.id}
          account={account}
          busy={busyId === account.id}
          onVerify={() => void verify(account)}
          onRemove={() => setRemoving(account)}
        />
      ))}
      {showForm ? (
        <GoogleDriveConnectForm
          savedClientId={settings.googleOauthClientId ?? ""}
          onConnect={connect}
          onCancel={accounts.length > 0 ? () => setAdding(false) : undefined}
          onConnected={() => setAdding(false)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="w-full min-h-[42px] px-[14px] flex items-center gap-[12px] text-left text-[12.5px] leading-[16px] font-medium text-[var(--profile-ink)] cursor-pointer hover:bg-[var(--fill-primary)] transition-colors"
        >
          <Plus className="w-[16px] h-[16px] mx-[1px] shrink-0" />
          {t("Conectar outra conta do Google Drive", "Connect another Google Drive account")}
        </button>
      )}
      <GithubTokenRow />
      <ForgeConfirmDialog
        open={removing !== null}
        title={t(`Remover ${removing?.label ?? ""}?`, `Remove ${removing?.label ?? ""}?`)}
        message={t(
          "Os projetos que enviam para esta conta param de enviar até você escolher outra. Os arquivos no Drive continuam lá.",
          "Projects that upload to this account stop uploading until you pick another. The files on Drive stay there."
        )}
        confirmLabel={t("Remover", "Remove")}
        cancelLabel={t("Cancelar", "Cancel")}
        onConfirm={() => {
          if (removing) void remove(removing);
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      />
    </SurfaceDisclosure>
  );
};
