import React, { useEffect, useState } from "react";
import { FolderPlus, Settings2, Trash2 } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { DetectedSyncFolder, StorageTarget, SyncProvider } from "../../types/models";
import { baseName, isSamePath } from "../../utils/paths";
import { DraftTextField } from "../DraftTextField";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeButton, ForgeConfirmDialog, ForgeSwitch } from "../ForgeUI";
import { SurfaceDisclosure, SurfaceRow, SurfaceToggleRow } from "../surface/ForgeSurface";

const PROVIDER_LABELS: Record<SyncProvider, string> = {
  dropbox: "Dropbox",
  google_drive: "Google Drive",
  one_drive: "OneDrive",
};

type NewTarget = Pick<StorageTarget, "label" | "rootPath" | "kind" | "provider">;

function createTarget(partial: NewTarget): StorageTarget {
  return {
    id: crypto.randomUUID(),
    enabled: true,
    keepLastCount: 0,
    channels: [],
    zipOnly: partial.kind === "synced_folder",
    ...partial,
  };
}

function parseChannels(raw: string): string[] {
  return [...new Set(raw.split(",").map((part) => part.trim()).filter(Boolean))];
}

const CopyTargetRow: React.FC<{
  target: StorageTarget;
  selected: boolean;
  onSelect: (selected: boolean) => void;
  onChange: (next: StorageTarget) => void;
  onRemove: () => void;
}> = ({ target, selected, onSelect, onChange, onRemove }) => {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);

  return (
    <div className="divide-y divide-[var(--divider)]">
      <div className="px-[14px] py-[9px] flex items-center gap-[10px]">
        <div className="min-w-0 flex-1 flex flex-col gap-[2px]">
          <span className="truncate text-[12.5px] leading-[16px] font-medium text-[var(--label-primary)]">
            {target.label}
          </span>
          <span className="text-[11.5px] leading-[15px] text-[var(--label-secondary)] [overflow-wrap:anywhere]">
            {target.rootPath}
          </span>
        </div>
        <ForgeIconButton
          label={t(`Opções de ${target.label}`, `Options of ${target.label}`)}
          active={editing}
          onClick={() => setEditing(!editing)}
        >
          <Settings2 className="w-[14px] h-[14px]" />
        </ForgeIconButton>
        <ForgeSwitch
          ariaLabel={t(`Copiar para ${target.label}`, `Copy to ${target.label}`)}
          checked={selected}
          onChange={onSelect}
          showStateText={false}
        />
      </div>
      {editing && (
        <div className="bg-[var(--fill-tertiary)] divide-y divide-[var(--divider)]">
          <SurfaceRow label={t("Nome", "Name")}>
            <DraftTextField
              aria-label={t("Nome", "Name")}
              value={target.label}
              onCommit={(label) => label.trim() && onChange({ ...target, label: label.trim() })}
              className="!w-[240px]"
            />
          </SurfaceRow>
          <SurfaceRow
            label={t("Quantas builds manter", "Builds to keep")}
            hint={t("De cada projeto. 0 mantém todas.", "Of each project. 0 keeps them all.")}
          >
            <DraftTextField
              type="number"
              min={0}
              aria-label={t("Quantas builds manter", "Builds to keep")}
              value={String(target.keepLastCount)}
              onCommit={(raw) =>
                onChange({ ...target, keepLastCount: Math.max(0, Math.round(Number(raw)) || 0) })
              }
              className="!w-[96px]"
            />
          </SurfaceRow>
          <SurfaceRow
            label={t("Só destes canais", "Only these channels")}
            hint={t("Separados por vírgula. Vazio aceita todos.", "Comma separated. Empty accepts all.")}
          >
            <DraftTextField
              aria-label={t("Só destes canais", "Only these channels")}
              value={target.channels.join(", ")}
              onCommit={(raw) => onChange({ ...target, channels: parseChannels(raw) })}
              className="!w-[240px]"
            />
          </SurfaceRow>
          <SurfaceToggleRow
            label={t("Copiar só o .zip", "Copy only the .zip")}
            checked={target.zipOnly}
            onChange={(zipOnly) => onChange({ ...target, zipOnly })}
          />
          <SurfaceRow
            label={t("Tirar esta pasta da lista", "Take this folder off the list")}
            hint={t("Os arquivos dela continuam lá.", "Its files stay there.")}
          >
            <ForgeButton size="sm" variant="danger" onClick={onRemove}>
              <Trash2 className="w-[13px] h-[13px]" />
              {t("Tirar", "Take off")}
            </ForgeButton>
          </SurfaceRow>
        </div>
      )}
    </div>
  );
};

/** Dropbox, Google Drive and OneDrive folders of this PC that are not on the list yet. */
const DetectedFolderRows: React.FC<{
  targets: StorageTarget[];
  onAdd: (folder: DetectedSyncFolder) => void;
}> = ({ targets, onAdd }) => {
  const { t } = useI18n();
  const [folders, setFolders] = useState<DetectedSyncFolder[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .detectStorageTargets()
      .then((list) => {
        if (!cancelled) setFolders(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return folders
    .filter((folder) => !targets.some((target) => isSamePath(target.rootPath, folder.rootPath)))
    .map((folder) => (
      <SurfaceRow
        key={folder.rootPath}
        label={folder.label || PROVIDER_LABELS[folder.provider]}
        hint={folder.rootPath}
      >
        <ForgeButton size="sm" onClick={() => onAdd(folder)}>
          {t("Usar", "Use")}
        </ForgeButton>
      </SurfaceRow>
    ));
};

/**
 * Other folders that also get the build. The list is shared by every project and each one
 * picks which folders it uses.
 */
export const CopyTargetsSection: React.FC<{
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
}> = ({ selectedIds, onSelect }) => {
  const { t } = useI18n();
  const { persistSettings, settings } = useWorkspace();
  const [removing, setRemoving] = useState<StorageTarget | null>(null);
  const targets = settings.storageTargets ?? [];
  const selected = targets.filter((target) => target.enabled && selectedIds.includes(target.id));

  const saveTargets = (storageTargets: StorageTarget[]) =>
    void persistSettings({ ...settings, storageTargets });

  const replaceTarget = (next: StorageTarget) =>
    saveTargets(targets.map((target) => (target.id === next.id ? next : target)));

  const addTarget = (partial: NewTarget) => {
    const target = createTarget(partial);
    saveTargets([...targets, target]);
    onSelect([...selectedIds, target.id]);
  };

  const addFolder = async () => {
    const rootPath = await api.pickFolder(t("Escolher pasta", "Pick a folder"));
    if (!rootPath) return;
    addTarget({ label: baseName(rootPath), rootPath, kind: "local_disk", provider: null });
  };

  const select = (target: StorageTarget, on: boolean) => {
    if (on && !target.enabled) replaceTarget({ ...target, enabled: true });
    onSelect(
      on
        ? [...selectedIds.filter((id) => id !== target.id), target.id]
        : selectedIds.filter((id) => id !== target.id)
    );
  };

  const remove = (target: StorageTarget) => {
    saveTargets(targets.filter((item) => item.id !== target.id));
    onSelect(selectedIds.filter((id) => id !== target.id));
    setRemoving(null);
  };

  return (
    <SurfaceDisclosure
      id="destination_copies"
      title={t("Copiar também para", "Also copy to")}
      summary={
        selected.length > 0
          ? selected.map((target) => target.label).join(", ")
          : t("Nenhuma pasta", "No folder")
      }
      flush
    >
      {targets.map((target) => (
        <CopyTargetRow
          key={target.id}
          target={target}
          selected={selected.includes(target)}
          onSelect={(on) => select(target, on)}
          onChange={replaceTarget}
          onRemove={() => setRemoving(target)}
        />
      ))}
      <DetectedFolderRows
        targets={targets}
        onAdd={(folder) =>
          addTarget({
            label: folder.label,
            rootPath: folder.rootPath,
            kind: "synced_folder",
            provider: folder.provider,
          })
        }
      />
      <SurfaceRow
        label={t("Outra pasta ou disco", "Another folder or disk")}
        hint={t("A build vai com a mesma organização de pastas.", "The build keeps the same folder layout.")}
      >
        <ForgeButton size="sm" onClick={() => void addFolder()}>
          <FolderPlus className="w-[13px] h-[13px]" />
          {t("Escolher…", "Choose…")}
        </ForgeButton>
      </SurfaceRow>
      <ForgeConfirmDialog
        open={removing !== null}
        title={t(`Tirar ${removing?.label ?? ""} da lista?`, `Take ${removing?.label ?? ""} off the list?`)}
        message={t(
          "Nenhum projeto copia mais para ela. Os arquivos que já estão lá continuam.",
          "No project copies to it anymore. The files already there stay."
        )}
        confirmLabel={t("Tirar", "Take off")}
        cancelLabel={t("Cancelar", "Cancel")}
        onConfirm={() => removing && remove(removing)}
        onCancel={() => setRemoving(null)}
      />
    </SurfaceDisclosure>
  );
};
