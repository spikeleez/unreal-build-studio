import React, { useState } from "react";
import { Cloud, FolderPlus, HardDrive, Radar, Trash2 } from "lucide-react";
import {
  ForgeButton,
  ForgeCard,
  ForgeCheckbox,
  ForgeStatusBadge,
  ForgeSwitch,
  ForgeTextField,
} from "../../components/ForgeUI";
import { api } from "../../api/tauri";
import { useI18n } from "../../i18n";
import type { DetectedSyncFolder, StorageTarget, SyncProvider } from "../../types/models";

const PROVIDER_LABELS: Record<SyncProvider, string> = {
  dropbox: "Dropbox",
  google_drive: "Google Drive",
  one_drive: "OneDrive",
};

const samePath = (a: string, b: string) =>
  a.replace(/[\\/]+$/, "").toLowerCase() === b.replace(/[\\/]+$/, "").toLowerCase();

function newTarget(partial: Pick<StorageTarget, "label" | "rootPath" | "kind" | "provider">): StorageTarget {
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
  const channels: string[] = [];
  for (const part of raw.split(",")) {
    const channel = part.trim();
    if (channel.length > 0 && !channels.includes(channel)) channels.push(channel);
  }
  return channels;
}

const TargetRow: React.FC<{
  target: StorageTarget;
  onChange: (next: StorageTarget) => void;
  onRemove: () => void;
}> = ({ target, onChange, onRemove }) => {
  const { t } = useI18n();
  const [channelsDraft, setChannelsDraft] = useState(target.channels.join(", "));
  const Icon = target.kind === "synced_folder" ? Cloud : HardDrive;

  return (
    <div className="flex flex-col gap-[10px] rounded-[10px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[12px]">
      <div className="flex items-center gap-[10px]">
        <Icon className="w-[15px] h-[15px] shrink-0 text-[var(--profile-ink)]" />
        <input
          value={target.label}
          onChange={(e) => onChange({ ...target, label: e.target.value })}
          className="flex-1 min-w-0 bg-transparent text-[13px] font-semibold text-[var(--label-primary)] outline-none"
        />
        <ForgeStatusBadge tone="neutral">
          {target.provider ? PROVIDER_LABELS[target.provider] : t("Disco local", "Local disk")}
        </ForgeStatusBadge>
        <ForgeSwitch checked={target.enabled} onChange={(enabled) => onChange({ ...target, enabled })} />
        <ForgeButton size="sm" variant="ghost" onClick={onRemove} title={t("Remover destino", "Remove target")}>
          <Trash2 className="w-[13px] h-[13px]" />
        </ForgeButton>
      </div>

      <ForgeTextField
        value={target.rootPath}
        onChange={(e) => onChange({ ...target, rootPath: e.target.value })}
        actionLabel={t("Procurar…", "Browse…")}
        onAction={async () => {
          const dir = await api.pickFolder(t("Pasta do destino", "Target folder"), target.rootPath || undefined);
          if (dir) onChange({ ...target, rootPath: dir });
        }}
      />

      <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr_auto] gap-[10px] items-center">
        <label className="flex items-center gap-[8px] text-[12px] text-[var(--label-secondary)]">
          {t("Manter", "Keep")}
          <input
            type="number"
            min={0}
            value={target.keepLastCount}
            onChange={(e) => onChange({ ...target, keepLastCount: Math.max(0, Number(e.target.value) || 0) })}
            className="w-[56px] h-[28px] px-[8px] rounded-[7px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[12px] text-[var(--label-primary)] outline-none"
          />
          {t("por perfil", "per profile")}
        </label>
        <input
          value={channelsDraft}
          onChange={(e) => setChannelsDraft(e.target.value)}
          onBlur={() => {
            const channels = parseChannels(channelsDraft);
            setChannelsDraft(channels.join(", "));
            onChange({ ...target, channels });
          }}
          placeholder={t("Todos os canais", "Every channel")}
          title={t("Canais aceitos, separados por vírgula", "Accepted channels, comma separated")}
          className="h-[28px] px-[9px] rounded-[7px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[12px] text-[var(--label-primary)] outline-none"
        />
        <ForgeCheckbox
          checked={target.zipOnly}
          onChange={(zipOnly) => onChange({ ...target, zipOnly })}
          label={t("Só o .zip", "Zip only")}
        />
      </div>
      <span className="text-[11px] leading-[14px] text-[var(--label-secondary)]">
        {target.keepLastCount === 0
          ? t("Mantém todas as cópias.", "Keeps every copy.")
          : t(
              `Apaga cópias mais antigas que as ${target.keepLastCount} últimas de cada perfil.`,
              `Deletes copies older than the last ${target.keepLastCount} of each profile.`
            )}
      </span>
    </div>
  );
};

export const StorageTargetsSection: React.FC<{
  targets: StorageTarget[];
  onChange: (targets: StorageTarget[]) => void;
}> = ({ targets, onChange }) => {
  const { t } = useI18n();
  const [detected, setDetected] = useState<DetectedSyncFolder[] | null>(null);
  const [detecting, setDetecting] = useState(false);

  const update = (id: string, next: StorageTarget) =>
    onChange(targets.map((target) => (target.id === id ? next : target)));

  const handleDetect = async () => {
    setDetecting(true);
    try {
      setDetected(await api.detectStorageTargets());
    } catch {
      setDetected([]);
    } finally {
      setDetecting(false);
    }
  };

  const handleAddFolder = async () => {
    const dir = await api.pickFolder(t("Pasta do destino", "Target folder"));
    if (!dir) return;
    const name = dir.split(/[\\/]/).filter(Boolean).pop() ?? dir;
    onChange([...targets, newTarget({ label: name, rootPath: dir, kind: "local_disk", provider: null })]);
  };

  const unregistered = (detected ?? []).filter((folder) => !targets.some((t) => samePath(t.rootPath, folder.rootPath)));

  return (
    <ForgeCard className="flex flex-col gap-[14px]">
      <div className="flex items-start justify-between gap-[12px] flex-wrap">
        <div className="flex flex-col gap-[3px] min-w-0">
          <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
            {t("Destinos de armazenamento", "Storage targets")}
          </h3>
          <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
            {t(
              "Outros discos ou pastas do Dropbox, Google Drive e OneDrive. Cada perfil escolhe para onde copiar a build, mantendo a mesma estrutura de pastas.",
              "Other disks or Dropbox, Google Drive and OneDrive folders. Each profile picks where to copy the build, keeping the same folder layout."
            )}
          </p>
        </div>
        <div className="flex items-center gap-[8px]">
          <ForgeButton size="sm" onClick={() => void handleDetect()} disabled={detecting}>
            <Radar className="w-[13px] h-[13px]" />
            {t("Detectar nuvem", "Detect cloud")}
          </ForgeButton>
          <ForgeButton size="sm" onClick={() => void handleAddFolder()}>
            <FolderPlus className="w-[13px] h-[13px]" />
            {t("Adicionar pasta", "Add folder")}
          </ForgeButton>
        </div>
      </div>

      {detected !== null && (
        <div className="flex flex-col gap-[6px]">
          {unregistered.length === 0 ? (
            <span className="text-[12px] text-[var(--label-secondary)]">
              {detected.length === 0
                ? t("Nenhuma pasta de nuvem encontrada neste PC.", "No cloud folder found on this PC.")
                : t("Todas as pastas encontradas já são destinos.", "Every folder found is already a target.")}
            </span>
          ) : (
            unregistered.map((folder) => (
              <div key={folder.rootPath} className="flex items-center justify-between gap-[10px] text-[12px]">
                <span className="flex items-center gap-[8px] min-w-0">
                  <Cloud className="w-[13px] h-[13px] shrink-0 text-[var(--label-secondary)]" />
                  <span className="font-semibold text-[var(--label-primary)]">{folder.label}</span>
                  <span className="font-mono-code text-[var(--label-secondary)] truncate">{folder.rootPath}</span>
                </span>
                <ForgeButton
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    onChange([
                      ...targets,
                      newTarget({
                        label: folder.label,
                        rootPath: folder.rootPath,
                        kind: "synced_folder",
                        provider: folder.provider,
                      }),
                    ])
                  }
                >
                  {t("Adicionar", "Add")}
                </ForgeButton>
              </div>
            ))
          )}
        </div>
      )}

      {targets.length === 0 ? (
        <span className="text-[12px] text-[var(--label-secondary)]">
          {t("Nenhum destino ainda. As builds ficam só na pasta de saída do perfil.", "No targets yet. Builds stay in the profile output folder.")}
        </span>
      ) : (
        <div className="flex flex-col gap-[10px]">
          {targets.map((target) => (
            <TargetRow
              key={target.id}
              target={target}
              onChange={(next) => update(target.id, next)}
              onRemove={() => onChange(targets.filter((t) => t.id !== target.id))}
            />
          ))}
        </div>
      )}
    </ForgeCard>
  );
};
