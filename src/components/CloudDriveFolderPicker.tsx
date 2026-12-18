import React, { useEffect, useState } from "react";
import {
  Check,
  ChevronRight,
  Cloud,
  Folder,
  FolderPlus,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import { api } from "../api/tauri";
import { ForgeButton, ForgeCheckbox, ForgeFieldLabel, ForgeSelect, ForgeStatusBadge } from "./ForgeUI";
import { useI18n } from "../i18n";
import type {
  CloudAccount,
  CloudDriveRoot,
  CloudRemoteFolder,
  CloudUploadTarget,
} from "../types/models";

interface BreadcrumbEntry {
  id: string;
  name: string;
}

export const DEFAULT_CLOUD_TARGET: CloudUploadTarget = {
  mode: "manual",
  accountId: "",
  driveId: "",
  driveName: "",
  isSharedDrive: false,
  folderId: "",
  folderName: "",
  folderPathLabel: "",
  deleteLocalAfterUpload: false,
  shareAnyoneWithLink: true,
};

export interface CloudDriveFolderPickerProps {
  accounts: CloudAccount[];
  target: CloudUploadTarget;
  onChange: (next: CloudUploadTarget) => void;
  onOpenCloudTab: () => void;
}

export const CloudDriveFolderPicker: React.FC<CloudDriveFolderPickerProps> = ({
  accounts,
  target,
  onChange,
  onOpenCloudTab,
}) => {
  const { t } = useI18n();
  const [drives, setDrives] = useState<CloudDriveRoot[]>([]);
  const [loadingDrives, setLoadingDrives] = useState(false);
  const [drivesError, setDrivesError] = useState<string | null>(null);

  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbEntry[]>([]);
  const [folders, setFolders] = useState<CloudRemoteFolder[]>([]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [foldersError, setFoldersError] = useState<string | null>(null);

  const [newFolderName, setNewFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);

  const selectedAccount = accounts.find((a) => a.id === target.accountId) ?? null;

  // Auto-select first local account if none selected yet or if imported from another PC
  useEffect(() => {
    if (
      accounts.length > 0 &&
      (!target.accountId || !accounts.some((a) => a.id === target.accountId))
    ) {
      onChange({
        ...target,
        accountId: accounts[0].id,
      });
    }
  }, [accounts, target.accountId]);

  const loadDrives = async (accountId: string) => {
    if (!accountId) {
      setDrives([]);
      return;
    }
    setLoadingDrives(true);
    setDrivesError(null);
    try {
      const list = await api.listCloudDrives(accountId);
      setDrives(list);
      if (list.length > 0 && !list.some((d) => d.id === target.driveId)) {
        // Prefer first Shared Drive automatically to protect personal quota!
        const preferred = list.find((d) => d.isSharedDrive) ?? list[0];
        onChange({
          ...target,
          accountId,
          driveId: preferred.id,
          driveName: preferred.name,
          isSharedDrive: preferred.isSharedDrive,
          folderId: preferred.id,
          folderName: preferred.name,
          folderPathLabel: preferred.name,
        });
        setBreadcrumbs([{ id: preferred.id, name: preferred.name }]);
      }
    } catch (e) {
      setDrivesError(String(e));
    } finally {
      setLoadingDrives(false);
    }
  };

  useEffect(() => {
    if (target.accountId) {
      void loadDrives(target.accountId);
    }
  }, [target.accountId]);

  const activeDrive = drives.find((d) => d.id === target.driveId) ?? null;
  const currentParentId =
    breadcrumbs.length > 0
      ? breadcrumbs[breadcrumbs.length - 1].id
      : target.folderId || target.driveId || "root";

  const loadFolders = async (accountId: string, drive: CloudDriveRoot | null, parentId: string) => {
    if (!accountId || !drive) {
      setFolders([]);
      return;
    }
    setLoadingFolders(true);
    setFoldersError(null);
    try {
      const list = await api.listCloudFolders(
        accountId,
        drive.isSharedDrive ? drive.id : null,
        parentId
      );
      setFolders(list);
    } catch (e) {
      setFoldersError(String(e));
    } finally {
      setLoadingFolders(false);
    }
  };

  useEffect(() => {
    if (target.accountId && activeDrive) {
      if (breadcrumbs.length === 0) {
        setBreadcrumbs([{ id: activeDrive.id, name: activeDrive.name }]);
      }
      void loadFolders(target.accountId, activeDrive, currentParentId);
    }
  }, [target.accountId, activeDrive?.id, currentParentId]);

  const handleSelectDrive = (driveId: string) => {
    const picked = drives.find((d) => d.id === driveId);
    if (!picked) return;
    setBreadcrumbs([{ id: picked.id, name: picked.name }]);
    onChange({
      ...target,
      driveId: picked.id,
      driveName: picked.name,
      isSharedDrive: picked.isSharedDrive,
      folderId: picked.id,
      folderName: picked.name,
      folderPathLabel: picked.name,
    });
  };

  const handleEnterFolder = (folder: CloudRemoteFolder) => {
    const nextTrail = [...breadcrumbs, { id: folder.id, name: folder.name }];
    setBreadcrumbs(nextTrail);
    onChange({
      ...target,
      folderId: folder.id,
      folderName: folder.name,
      folderPathLabel: nextTrail.map((b) => b.name).join(" / "),
    });
  };

  const handleClickBreadcrumb = (idx: number) => {
    const nextTrail = breadcrumbs.slice(0, idx + 1);
    const last = nextTrail[nextTrail.length - 1];
    if (!last) return;
    setBreadcrumbs(nextTrail);
    onChange({
      ...target,
      folderId: last.id,
      folderName: last.name,
      folderPathLabel: nextTrail.map((b) => b.name).join(" / "),
    });
  };

  const handleCreateFolder = async () => {
    if (!target.accountId || !activeDrive || !newFolderName.trim()) return;
    setCreatingFolder(true);
    setFoldersError(null);
    try {
      const created = await api.createCloudFolder(
        target.accountId,
        activeDrive.isSharedDrive ? activeDrive.id : null,
        currentParentId,
        newFolderName.trim()
      );
      setNewFolderName("");
      setFolders((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
      );
      handleEnterFolder(created);
    } catch (e) {
      setFoldersError(String(e));
    } finally {
      setCreatingFolder(false);
    }
  };

  if (accounts.length === 0) {
    return (
      <div className="rounded-[12px] border border-dashed border-[var(--profile-accent)]/40 bg-[var(--profile-tint)]/35 p-[16px] flex flex-col gap-[10px]">
        <div className="flex items-start gap-[10px]">
          <Cloud className="w-[18px] h-[18px] text-[var(--profile-ink)] shrink-0 mt-[1px]" />
          <div className="flex flex-col gap-[3px]">
            <span className="text-[13px] font-semibold text-[var(--label-primary)]">
              {t("Nenhuma conta Google Drive conectada", "No Google Drive account connected")}
            </span>
            <p className="text-[12px] leading-[17px] text-[var(--label-secondary)] m-0">
              {t(
                "Conecte seu Google Drive (ou uma Service Account da empresa) na aba Nuvem para enviar builds direto para Drives Compartilhados sem gastar sua cota pessoal e sem instalar o aplicativo do Google Drive.",
                "Connect Google Drive (or a company Service Account) in the Cloud tab to upload builds directly into Shared Drives without using personal quota or installing Google Drive Desktop."
              )}
            </p>
          </div>
        </div>
        <div>
          <ForgeButton size="sm" variant="primary" onClick={onOpenCloudTab}>
            <Cloud className="w-[14px] h-[14px]" />
            {t("Configurar na aba Nuvem →", "Configure in Cloud tab →")}
          </ForgeButton>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[13px] flex flex-col gap-[12px]">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
        <ForgeFieldLabel label={t("Conta Google conectada", "Connected Google account")}>
          <ForgeSelect
            value={target.accountId}
            onChange={(e) => {
              setBreadcrumbs([]);
              onChange({
                ...target,
                accountId: e.target.value,
                driveId: "",
                driveName: "",
                folderId: "",
                folderName: "",
                folderPathLabel: "",
              });
            }}
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.label} {acc.email ? `(${acc.email})` : ""}
              </option>
            ))}
          </ForgeSelect>
        </ForgeFieldLabel>

        <ForgeFieldLabel
          label={t("Drive de destino (Organização / Pessoal)", "Target Drive (Org / Personal)")}
        >
          <div className="flex items-center gap-[6px]">
            <ForgeSelect
              value={target.driveId}
              disabled={loadingDrives || drives.length === 0}
              onChange={(e) => handleSelectDrive(e.target.value)}
            >
              {drives.length === 0 ? (
                <option value="">
                  {loadingDrives
                    ? t("Carregando Drives…", "Loading Drives…")
                    : t("Nenhum Drive encontrado", "No Drives found")}
                </option>
              ) : (
                drives.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.isSharedDrive
                      ? `★ ${d.name} (${t("Drive Compartilhado · Empresa", "Shared Drive · Org")})`
                      : `${d.name} (${t("Cota desta conta", "Account quota")})`}
                  </option>
                ))
              )}
            </ForgeSelect>
            <ForgeButton
              size="sm"
              variant="secondary"
              disabled={loadingDrives || !selectedAccount}
              onClick={() => selectedAccount && void loadDrives(selectedAccount.id)}
              title={t("Atualizar lista de Drives", "Refresh Drives list")}
            >
              <RefreshCw className={`w-[13px] h-[13px] ${loadingDrives ? "animate-spin" : ""}`} />
            </ForgeButton>
          </div>
        </ForgeFieldLabel>
      </div>

      {/* Quota protection status pill */}
      {activeDrive && (
        <div
          className={`rounded-[9px] border px-[10px] py-[7px] flex items-center justify-between gap-[10px] flex-wrap text-[11.5px] ${
            activeDrive.isSharedDrive
              ? "border-[var(--green)]/30 bg-[var(--tint-green)]/50 text-[var(--green)]"
              : "border-[var(--yellow)]/30 bg-[var(--tint-yellow)]/45 text-[var(--yellow)]"
          }`}
        >
          <span className="inline-flex items-center gap-[6px] font-medium">
            {activeDrive.isSharedDrive ? (
              <ShieldCheck className="w-[14px] h-[14px] shrink-0" />
            ) : (
              <AlertTriangle className="w-[14px] h-[14px] shrink-0" />
            )}
            {activeDrive.isSharedDrive
              ? t(
                  "Drive Compartilhado (Workspace): usa 100% da cota da empresa e 0 GB do seu Drive pessoal.",
                  "Shared Drive (Workspace): uses 100% company quota and 0 GB of your personal Drive."
                )
              : t(
                  "Meu Drive: o upload usará o espaço da conta conectada acima. Para usar o espaço da empresa sem gastar sua cota, escolha um Drive Compartilhado ou conecte a conta da empresa.",
                  "My Drive: uploads use this connected account's quota. To use company space without spending personal quota, pick a Shared Drive or connect the company account."
                )}
          </span>
        </div>
      )}

      {drivesError && (
        <div className="text-[11.5px] text-[var(--red)]">{drivesError}</div>
      )}

      {/* Remote Folder Browser */}
      {activeDrive && (
        <div className="rounded-[10px] border border-[var(--divider)] bg-[var(--fill-secondary)] p-[10px] flex flex-col gap-[8px]">
          <div className="flex items-center justify-between gap-[8px] flex-wrap">
            <div className="flex items-center gap-[4px] flex-wrap text-[11.5px] min-w-0">
              {breadcrumbs.map((bc, idx) => (
                <React.Fragment key={bc.id}>
                  {idx > 0 && <ChevronRight className="w-[12px] h-[12px] text-[var(--label-tertiary)]" />}
                  <button
                    type="button"
                    onClick={() => handleClickBreadcrumb(idx)}
                    className={`px-[6px] py-[2px] rounded-[6px] cursor-pointer transition-colors ${
                      idx === breadcrumbs.length - 1
                        ? "bg-[var(--profile-tint)] text-[var(--profile-ink)] font-semibold"
                        : "text-[var(--label-secondary)] hover:bg-[var(--fill-hover)] hover:text-[var(--label-primary)]"
                    }`}
                  >
                    {idx === 0 && (
                      <HardDrive className="w-[11px] h-[11px] inline mr-[4px] -mt-[1px]" />
                    )}
                    {bc.name}
                  </button>
                </React.Fragment>
              ))}
            </div>
            <ForgeStatusBadge tone="green">
              <Check className="w-[11px] h-[11px]" />
              {t("Destino selecionado", "Selected target")}
            </ForgeStatusBadge>
          </div>

          <div className="max-h-[136px] overflow-y-auto flex flex-col gap-[4px] pr-[2px]">
            {loadingFolders ? (
              <div className="py-[14px] flex items-center justify-center gap-[7px] text-[12px] text-[var(--label-secondary)]">
                <Loader2 className="w-[14px] h-[14px] animate-spin text-[var(--profile-ink)]" />
                {t("Carregando subpastas…", "Loading folders…")}
              </div>
            ) : folders.length === 0 ? (
              <div className="py-[10px] text-center text-[11.5px] text-[var(--label-tertiary)]">
                {t(
                  "Nenhuma subpasta aqui — a build será salva diretamente nesta pasta.",
                  "No subfolders here — the build will be uploaded directly into this folder."
                )}
              </div>
            ) : (
              folders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => handleEnterFolder(folder)}
                  className="w-full rounded-[8px] px-[9px] py-[6px] flex items-center justify-between gap-[8px] text-left hover:bg-[var(--fill-hover)] cursor-pointer transition-colors"
                >
                  <span className="inline-flex items-center gap-[7px] text-[12px] text-[var(--label-primary)] truncate">
                    <Folder className="w-[14px] h-[14px] text-[var(--profile-ink)] shrink-0" />
                    <span className="truncate">{folder.name}</span>
                  </span>
                  <ChevronRight className="w-[13px] h-[13px] text-[var(--label-tertiary)] shrink-0" />
                </button>
              ))
            )}
          </div>

          {foldersError && (
            <div className="text-[11.5px] text-[var(--red)]">{foldersError}</div>
          )}

          {/* Create new subfolder inline */}
          <div className="flex items-center gap-[6px] pt-[4px] border-t border-[var(--divider)]">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleCreateFolder();
              }}
              placeholder={t("Criar nova pasta aqui (ex.: Builds_QA)…", "Create new folder here (e.g. Builds_QA)…")}
              className="flex-1 h-[30px] rounded-[8px] border border-[var(--border-control)] bg-[var(--surface-input)] px-[10px] text-[12px] text-[var(--label-primary)] placeholder:text-[var(--label-secondary)]/70 outline-none focus:border-[var(--profile-accent)]"
            />
            <ForgeButton
              size="sm"
              variant="secondary"
              disabled={creatingFolder || !newFolderName.trim()}
              onClick={() => void handleCreateFolder()}
            >
              {creatingFolder ? (
                <Loader2 className="w-[13px] h-[13px] animate-spin" />
              ) : (
                <FolderPlus className="w-[13px] h-[13px]" />
              )}
              {t("Nova pasta", "New folder")}
            </ForgeButton>
          </div>
        </div>
      )}

      {/* Upload Options */}
      <div className="flex flex-col gap-[7px] pt-[2px]">
        <ForgeCheckbox
          checked={target.shareAnyoneWithLink}
          onChange={(v) => onChange({ ...target, shareAnyoneWithLink: v })}
          label={t(
            "Gerar link compartilhável automático (qualquer pessoa com o link) para enviar nos Webhooks",
            "Generate shareable link automatically (anyone with the link) for Webhooks"
          )}
        />
        <ForgeCheckbox
          checked={target.deleteLocalAfterUpload}
          onChange={(v) => onChange({ ...target, deleteLocalAfterUpload: v })}
          label={t(
            "Usar pasta temporária automática no PC e apagar após o upload (economiza SSD e dispensa configurar caminho local)",
            "Use automatic temporary folder on PC and delete after upload (saves SSD and requires no local path setup)"
          )}
        />
      </div>
    </div>
  );
};
