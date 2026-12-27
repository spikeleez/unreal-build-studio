import React, { useState } from "react";
import { ChevronRight, Folder, FolderPlus, Loader2, RefreshCw } from "lucide-react";
import { useI18n } from "../../i18n";
import type { CloudAccount, CloudUploadTarget } from "../../types/models";
import { BrandIconDrive } from "../BrandIcons";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeButton, ForgeCallout, ForgeSelect, ForgeTextField } from "../ForgeUI";
import { SurfaceRow, SurfaceRows, SurfaceToggleRow } from "../surface/ForgeSurface";
import { useCloudFolderBrowser, type CloudFolderBrowser } from "./useCloudFolderBrowser";

const FolderList: React.FC<{ browser: CloudFolderBrowser }> = ({ browser }) => {
  const { t } = useI18n();
  const [newFolder, setNewFolder] = useState("");

  const createFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await browser.createFolder(newFolder)) setNewFolder("");
  };

  return (
    <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--fill-tertiary)] overflow-hidden">
      <div className="min-h-[44px] pl-[10px] pr-[8px] py-[6px] flex items-center gap-[8px] border-b border-[var(--divider)]">
        <nav
          aria-label={t("Pasta escolhida", "Chosen folder")}
          className="min-w-0 flex-1 flex flex-wrap items-center gap-[2px]"
        >
          {browser.trail.map((crumb, index) => {
            const isLast = index === browser.trail.length - 1;
            return (
              <React.Fragment key={`${index}-${crumb.id || crumb.name}`}>
                {index > 0 && (
                  <ChevronRight className="w-[12px] h-[12px] shrink-0 text-[var(--label-tertiary)]" />
                )}
                <button
                  type="button"
                  disabled={!crumb.id || isLast}
                  aria-current={isLast ? "location" : undefined}
                  onClick={() => browser.openCrumb(index)}
                  className={`max-w-[200px] truncate px-[6px] py-[3px] rounded-[7px] text-[12px] leading-[16px] transition-colors ${
                    isLast
                      ? "font-semibold text-[var(--label-primary)]"
                      : "text-[var(--label-secondary)] enabled:cursor-pointer enabled:hover:text-[var(--label-primary)] enabled:hover:bg-[var(--fill-primary)]"
                  }`}
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            );
          })}
        </nav>
        <ForgeIconButton
          size="sm"
          label={t("Atualizar pastas", "Refresh folders")}
          disabled={browser.loadingFolders || browser.loadingDrives}
          onClick={browser.reload}
        >
          <RefreshCw className="w-[14px] h-[14px]" />
        </ForgeIconButton>
      </div>

      <div className="h-[172px] overflow-y-auto p-[6px]" aria-busy={browser.loadingFolders}>
        {browser.loadingFolders || browser.loadingDrives ? (
          <div className="h-full flex items-center justify-center">
            <Loader2 className="w-[16px] h-[16px] animate-spin text-[var(--label-secondary)]" />
          </div>
        ) : browser.folders.length === 0 ? (
          <div className="h-full flex items-center justify-center text-[12px] leading-[16px] text-[var(--label-secondary)]">
            {t("As builds ficam nesta pasta.", "Builds stay in this folder.")}
          </div>
        ) : (
          browser.folders.map((folder) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => browser.openFolder(folder)}
              className="w-full px-[8px] py-[7px] rounded-[9px] flex items-center gap-[9px] text-left cursor-pointer hover:bg-[var(--fill-primary)] transition-colors"
            >
              <Folder className="w-[15px] h-[15px] shrink-0 text-[var(--profile-ink)]" />
              <span className="min-w-0 flex-1 truncate text-[12.5px] leading-[16px] text-[var(--label-primary)]">
                {folder.name}
              </span>
              <ChevronRight className="w-[13px] h-[13px] shrink-0 text-[var(--label-tertiary)]" />
            </button>
          ))
        )}
      </div>

      <form
        onSubmit={(e) => void createFolder(e)}
        className="p-[8px] flex items-center gap-[8px] border-t border-[var(--divider)]"
      >
        <ForgeTextField
          aria-label={t("Nome da nova pasta", "New folder name")}
          value={newFolder}
          onChange={(e) => setNewFolder(e.target.value)}
          placeholder={t("Nova pasta aqui…", "New folder here…")}
        />
        <ForgeButton
          type="submit"
          size="sm"
          disabled={browser.creatingFolder || !newFolder.trim()}
        >
          <FolderPlus className="w-[13px] h-[13px]" />
          {t("Criar", "Create")}
        </ForgeButton>
      </form>
    </div>
  );
};

export interface CloudFolderSectionProps {
  accounts: CloudAccount[];
  target: CloudUploadTarget;
  onChange: (next: CloudUploadTarget) => void;
  onConnect: () => void;
}

const ConnectedCloudFolder: React.FC<Omit<CloudFolderSectionProps, "onConnect">> = ({
  accounts,
  target,
  onChange,
}) => {
  const { t } = useI18n();
  const browser = useCloudFolderBrowser(accounts, target, onChange);

  return (
    <>
      <SurfaceRows>
        {accounts.length > 1 && (
          <SurfaceRow label={t("Conta", "Account")}>
            <ForgeSelect
              aria-label={t("Conta", "Account")}
              value={target.accountId}
              onChange={(e) => browser.selectAccount(e.target.value)}
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.label || account.email}
                </option>
              ))}
            </ForgeSelect>
          </SurfaceRow>
        )}
        <SurfaceRow
          label="Drive"
          hint={
            target.isSharedDrive
              ? t("Usa o espaço da empresa.", "Uses the company storage.")
              : t("Usa o espaço da sua conta.", "Uses your account storage.")
          }
        >
          <ForgeSelect
            aria-label="Drive"
            value={target.driveId}
            disabled={browser.drives.length === 0}
            onChange={(e) => browser.selectDrive(e.target.value)}
          >
            {browser.drives.length === 0 && (
              <option value={target.driveId}>
                {target.driveName ||
                  (browser.loadingDrives
                    ? t("Carregando…", "Loading…")
                    : t("Nenhum drive", "No drives"))}
              </option>
            )}
            {browser.drives.map((drive) => (
              <option key={drive.id} value={drive.id}>
                {drive.name}
              </option>
            ))}
          </ForgeSelect>
        </SurfaceRow>
      </SurfaceRows>
      {browser.error && <ForgeCallout tone="red">{browser.error}</ForgeCallout>}
      <FolderList browser={browser} />
      <SurfaceRows>
        <SurfaceToggleRow
          label={t("Apagar do PC depois de enviar", "Delete from the PC after uploading")}
          checked={target.deleteLocalAfterUpload}
          onChange={(v) => onChange({ ...target, deleteLocalAfterUpload: v })}
        />
        <SurfaceToggleRow
          label={t("Link aberto para quem receber", "Link open to anyone who gets it")}
          hint={t(
            "É o link que vai nas notificações.",
            "This is the link sent in the notifications."
          )}
          checked={target.shareAnyoneWithLink}
          onChange={(v) => onChange({ ...target, shareAnyoneWithLink: v })}
        />
      </SurfaceRows>
    </>
  );
};

export const CloudFolderSection: React.FC<CloudFolderSectionProps> = ({
  accounts,
  target,
  onChange,
  onConnect,
}) => {
  const { t } = useI18n();
  if (accounts.length === 0) {
    return (
      <div className="rounded-[13px] border border-dashed border-[var(--border-control)] px-[16px] py-[22px] flex flex-col items-center gap-[12px] text-center">
        <BrandIconDrive className="w-[22px] h-[22px] text-[var(--label-secondary)]" />
        <span className="text-[12.5px] leading-[17px] text-[var(--label-secondary)]">
          {t("Nenhuma conta conectada neste PC.", "No account connected on this PC.")}
        </span>
        <ForgeButton variant="primary" onClick={onConnect}>
          {t("Conectar Google Drive", "Connect Google Drive")}
        </ForgeButton>
      </div>
    );
  }
  return <ConnectedCloudFolder accounts={accounts} target={target} onChange={onChange} />;
};
