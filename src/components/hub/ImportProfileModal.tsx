import React, { useEffect, useMemo, useState } from "react";
import { FolderOpen, Loader2 } from "lucide-react";
import { api } from "../../api/tauri";
import type { ProfileImportCommit } from "../../app/hooks/useProfileImport";
import { useI18n } from "../../i18n";
import type { CloudAccount, ProfileImportPreview } from "../../types/models";
import { ForgeButton, ForgeFieldLabel, ForgeModal, ForgeSelect, ForgeTextField } from "../ForgeUI";
import { ForgeSegmentedControl } from "../ForgeSegmentedControl";

type ImportTarget = "existing" | "new";

const PathField: React.FC<{
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onBrowse: () => void;
}> = ({ label, value, placeholder, onChange, onBrowse }) => {
  const { t } = useI18n();
  return (
    <ForgeFieldLabel label={label}>
      <div className="flex items-center gap-[8px]">
        <div className="min-w-0 flex-1">
          <ForgeTextField
            aria-label={label}
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
        <ForgeButton onClick={onBrowse}>
          <FolderOpen className="w-[14px] h-[14px]" />
          {t("Procurar", "Browse")}
        </ForgeButton>
      </div>
    </ForgeFieldLabel>
  );
};

export interface ImportProfileModalProps {
  open: boolean;
  applying: boolean;
  preview: ProfileImportPreview | null;
  cloudAccounts: CloudAccount[];
  defaultBuildsRoot: string;
  onClose: () => void;
  onApply: (commit: ProfileImportCommit) => Promise<void>;
}

/** Reviews an exported configuration, asking only for what this PC does not have. */
export const ImportProfileModal: React.FC<ImportProfileModalProps> = ({
  open,
  applying,
  preview,
  cloudAccounts,
  defaultBuildsRoot,
  onClose,
  onApply,
}) => {
  const { t } = useI18n();
  const [target, setTarget] = useState<ImportTarget>("new");
  const [name, setName] = useState("");
  const [uprojectPath, setUprojectPath] = useState("");
  const [outputRootDir, setOutputRootDir] = useState("");
  const [cloudAccountId, setCloudAccountId] = useState("");
  const [webhookUrls, setWebhookUrls] = useState<Record<string, string>>({});

  const driveAccounts = useMemo(
    () => cloudAccounts.filter((account) => account.provider === "google_drive"),
    [cloudAccounts]
  );

  useEffect(() => {
    if (!open || !preview) return;
    const output = preview.resolvedProfile.outputConfig;
    setTarget(preview.matchedProfileId ? "existing" : "new");
    setName(preview.sourceName);
    setUprojectPath(preview.resolvedProfile.uprojectPath);
    setOutputRootDir(output.outputRootDir || defaultBuildsRoot);
    setCloudAccountId(
      output.cloudTarget?.accountId || (driveAccounts.length === 1 ? driveAccounts[0].id : "")
    );
    setWebhookUrls({});
  }, [open, preview, defaultBuildsRoot, driveAccounts]);

  if (!preview) return null;

  const title = t(`Importar ${preview.sourceName}`, `Import ${preview.sourceName}`);
  const missingWebhooks = preview.webhookPrompts.filter((webhook) => !webhook.alreadyConfigured);
  const asksForOutput = preview.needsOutputRootDir && !preview.usesAutoCloudStaging;
  const asksForAccount = preview.cloudAccountState === "choose_account" && driveAccounts.length > 1;
  const updatesExisting = target === "existing";

  const browseProject = async () => {
    const picked = await api.pickFile(t("Projeto da Unreal", "Unreal project"), [
      { name: "Unreal Project", extensions: ["uproject"] },
    ]);
    if (picked) setUprojectPath(picked);
  };

  const browseOutput = async () => {
    const picked = await api.pickFolder(
      t("Pasta das builds", "Builds folder"),
      outputRootDir || undefined
    );
    if (picked) setOutputRootDir(picked);
  };

  const apply = () =>
    void onApply({
      updatesExisting,
      name: updatesExisting ? preview.matchedProfileName ?? name : name,
      uprojectPath,
      outputRootDir,
      cloudAccountId,
      webhookUrls,
    });

  return (
    <ForgeModal
      open={open}
      onClose={onClose}
      dismissible={!applying}
      label={title}
      maxWidth="max-w-[560px]"
      footer={
        <>
          <ForgeButton variant="ghost" disabled={applying} onClick={onClose}>
            {t("Cancelar", "Cancel")}
          </ForgeButton>
          <ForgeButton
            variant="primary"
            disabled={applying || !uprojectPath.trim()}
            onClick={apply}
          >
            {applying && <Loader2 className="w-[14px] h-[14px] animate-spin" />}
            {updatesExisting ? t("Atualizar", "Update") : t("Adicionar ao Hub", "Add to the Hub")}
          </ForgeButton>
        </>
      }
    >
      <div className="flex flex-col gap-[4px]">
        <h2 className="m-0 text-[16px] leading-[21px] font-bold text-[var(--label-primary)]">
          {title}
        </h2>
        {preview.exportedBy && (
          <p className="m-0 text-[12.5px] leading-[17px] text-[var(--label-secondary)]">
            {t(`Exportado por ${preview.exportedBy}`, `Exported by ${preview.exportedBy}`)}
          </p>
        )}
      </div>

      {preview.matchedProfileId && (
        <ForgeSegmentedControl<ImportTarget>
          layoutId="import-profile-target"
          label={t("Onde aplicar", "Where to apply")}
          value={target}
          onChange={setTarget}
          options={[
            {
              id: "existing",
              label: t(
                `Atualizar ${preview.matchedProfileName}`,
                `Update ${preview.matchedProfileName}`
              ),
            },
            { id: "new", label: t("Adicionar como novo", "Add as new") },
          ]}
        />
      )}

      {!updatesExisting && (
        <ForgeFieldLabel label={t("Nome no Hub", "Name in the Hub")}>
          <ForgeTextField
            aria-label={t("Nome no Hub", "Name in the Hub")}
            value={name}
            placeholder={preview.sourceName}
            onChange={(e) => setName(e.target.value)}
          />
        </ForgeFieldLabel>
      )}

      <PathField
        label={t("Projeto neste PC", "Project on this PC")}
        value={uprojectPath}
        placeholder={t("D:\\Projetos\\Jogo\\Jogo.uproject", "D:\\Projects\\Game\\Game.uproject")}
        onChange={setUprojectPath}
        onBrowse={() => void browseProject()}
      />

      {asksForOutput && (
        <PathField
          label={t("Pasta das builds", "Builds folder")}
          value={outputRootDir}
          placeholder={defaultBuildsRoot}
          onChange={setOutputRootDir}
          onBrowse={() => void browseOutput()}
        />
      )}

      {asksForAccount && (
        <ForgeFieldLabel label={t("Conta do Google Drive", "Google Drive account")}>
          <ForgeSelect
            aria-label={t("Conta do Google Drive", "Google Drive account")}
            value={cloudAccountId}
            onChange={(e) => setCloudAccountId(e.target.value)}
          >
            <option value="">{t("Escolher depois", "Choose later")}</option>
            {driveAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.label}
              </option>
            ))}
          </ForgeSelect>
        </ForgeFieldLabel>
      )}

      {missingWebhooks.map((webhook) => (
        <ForgeFieldLabel
          key={webhook.targetId}
          label={t(`Webhook de ${webhook.label} (opcional)`, `${webhook.label} webhook (optional)`)}
        >
          <ForgeTextField
            type="password"
            aria-label={`Webhook ${webhook.label}`}
            value={webhookUrls[webhook.targetId] ?? ""}
            placeholder="https://"
            onChange={(e) =>
              setWebhookUrls((current) => ({ ...current, [webhook.targetId]: e.target.value }))
            }
          />
        </ForgeFieldLabel>
      ))}

      <p className="m-0 text-[12px] leading-[17px] text-[var(--label-secondary)]">
        {t(
          "O resto da configuração já vem pronto. Senhas e contas não vão no arquivo: conecte a Steam e o Drive pelo card do projeto.",
          "The rest of the configuration is ready. Passwords and accounts are not in the file: connect Steam and Drive from the project card."
        )}
      </p>
    </ForgeModal>
  );
};
