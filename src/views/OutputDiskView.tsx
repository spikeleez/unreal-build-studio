import React, { useMemo, useState } from "react";
import type {
  ArtifactCleanupResult,
  BuildHistoryEntry,
  BuildProfile,
  DiskVolumeInfo,
  OutputRetentionPolicy,
} from "../types/models";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeCheckbox,
  ForgeFieldLabel,
  ForgeFooterBar,
  ForgeKeyValue,
  ForgeModal,
  ForgePageHeader,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeSwitch,
  ForgeTextField,
  type ScreenId,
} from "../components/ForgeUI";
import { formatBytes } from "../utils/format";
import { api } from "../api/tauri";

export const CleanupConfirmModal: React.FC<{
  open: boolean;
  onClose: () => void;
  profileName: string;
  diskInfo: DiskVolumeInfo | null;
  latestSuccessfulId: string | null;
  onCleaned: (res: ArtifactCleanupResult) => void;
}> = ({
  open,
  onClose,
  profileName,
  diskInfo,
  latestSuccessfulId,
  onCleaned,
}) => {
  const items = diskInfo?.items ?? [];
  const removableItems = useMemo(
    () => items.filter((it) => !it.pinned && it.historyId !== latestSuccessfulId),
    [items, latestSuccessfulId]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [understood, setUnderstood] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setSelectedIds(removableItems.map((it) => it.historyId));
      setUnderstood(false);
      setError(null);
    }
  }, [open]);

  const totalToFree = useMemo(() => {
    return items
      .filter((it) => selectedIds.includes(it.historyId))
      .reduce((sum, it) => sum + it.sizeBytes, 0);
  }, [items, selectedIds]);

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleConfirm = async () => {
    if (selectedIds.length === 0 || !understood) return;
    setCleaning(true);
    setError(null);
    try {
      const res = await api.deleteBuildArtifacts(selectedIds);
      onCleaned(res);
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setCleaning(false);
    }
  };

  return (
    <ForgeModal open={open} onClose={onClose} maxWidth="max-w-[560px]">
      <span className="text-[10px] leading-[13px] text-[var(--profile-ink)] uppercase">
        ARMAZENAMENTO / {profileName.toUpperCase()}
      </span>
      <h2 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
        Liberar {formatBytes(totalToFree)} de espaço?
      </h2>
      <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
        A limpeza remove somente os artefatos locais selecionados (pastas e ZIPs).
        Esta ação não pode ser desfeita.
      </p>

      <ForgeCard className="flex flex-col gap-[10px] max-h-[240px] overflow-y-auto">
        {items.length === 0 && (
          <p className="text-[12px] text-[var(--label-secondary)]">
            Nenhuma pasta de build encontrada no disco para este volume.
          </p>
        )}

        {items.map((it) => {
          const isProtected = it.pinned || it.historyId === latestSuccessfulId;
          const badgeText = it.pinned
            ? "Fixada"
            : it.historyId === latestSuccessfulId
            ? "Em uso"
            : null;
          const isChecked = selectedIds.includes(it.historyId);

          return (
            <div
              key={it.historyId}
              className="flex items-center justify-between gap-[12px] text-[12px] leading-[15px]"
            >
              {isProtected ? (
                <span className="text-[var(--label-secondary)] truncate">
                  #{it.buildNumber} · {it.version} ·{" "}
                  <span className="text-[var(--profile-ink)]">{badgeText}</span>
                </span>
              ) : (
                <ForgeCheckbox
                  checked={isChecked}
                  onChange={() => toggleId(it.historyId)}
                  label={`#${it.buildNumber} · ${it.version} (${it.label})`}
                />
              )}
              <span className="font-semibold text-[var(--label-primary)] shrink-0">
                {isProtected ? "Preservada" : formatBytes(it.sizeBytes)}
              </span>
            </div>
          );
        })}
      </ForgeCard>

      <ForgeCallout tone="accent">
        O histórico, os logs e as builds enviadas à Steam não serão removidos.
      </ForgeCallout>

      {removableItems.length > 0 && (
        <ForgeCheckbox
          checked={understood}
          onChange={setUnderstood}
          label="Entendo que as pastas e os ZIPs selecionados serão excluídos definitivamente."
        />
      )}

      {error && <ForgeCallout tone="red">{error}</ForgeCallout>}

      <div className="flex items-center justify-end gap-[10px] pt-[4px]">
        <ForgeButton onClick={onClose}>Manter arquivos</ForgeButton>
        <ForgeButton
          variant="danger"
          disabled={cleaning || selectedIds.length === 0 || !understood}
          onClick={() => void handleConfirm()}
        >
          {cleaning
            ? "Excluindo…"
            : `Excluir ${selectedIds.length} ${
                selectedIds.length === 1 ? "build local" : "builds locais"
              }`}
        </ForgeButton>
      </div>
    </ForgeModal>
  );
};

export const OutputDiskView: React.FC<{
  profile: BuildProfile;
  previewOutDir: string;
  previewZipPath: string;
  diskInfo: DiskVolumeInfo | null;
  history: BuildHistoryEntry[];
  isRunning: boolean;
  onChangeProfile: (p: BuildProfile) => void;
  onPickOutputRoot: () => void;
  onPickZipDir: () => void;
  onRunZipOnly: () => void;
  onOpenCleanupModal: () => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  profile,
  previewOutDir,
  previewZipPath,
  diskInfo,
  history,
  isRunning,
  onChangeProfile,
  onPickOutputRoot,
  onPickZipDir,
  onRunZipOnly,
  onOpenCleanupModal,
  onNavigate,
}) => {
  const oc = profile.outputConfig;
  const uc = profile.unrealConfig;

  const patchOc = (partial: Partial<BuildProfile["outputConfig"]>) => {
    onChangeProfile({
      ...profile,
      outputConfig: { ...oc, ...partial },
    });
  };

  const patchUc = (partial: Partial<BuildProfile["unrealConfig"]>) => {
    onChangeProfile({
      ...profile,
      unrealConfig: { ...uc, ...partial },
    });
  };

  const removableCount = (diskInfo?.items ?? []).filter(
    (it) => !it.pinned && it.historyId !== history.find((h) => h.status === "success")?.id
  ).length;

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb="WORKSPACE   /   SAÍDA E ARMAZENAMENTO"
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title="Espaço para a próxima entrega."
        subtitle="Defina onde salvar, o que preservar e quando compactar."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
          {/* Card 1: Onde sua build vai morar */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Onde sua build vai morar
            </h2>

            <ForgeFieldLabel label="Pasta de saída">
              <ForgeTextField
                value={oc.outputRootDir}
                onChange={(e) => patchOc({ outputRootDir: e.target.value })}
                placeholder="D:\Builds\MeuJogo"
                actionLabel="Procurar…"
                onAction={onPickOutputRoot}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label="Nome da pasta (padrão)"
              hint={`Prévia: ${previewOutDir || "—"}`}
            >
              <ForgeTextField
                value={oc.folderNamePattern}
                onChange={(e) => patchOc({ folderNamePattern: e.target.value })}
                placeholder="{ProjectName}_{Config}_v{Version}"
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label="Tokens disponíveis">
              <div className="flex flex-wrap gap-[6px]">
                {[
                  "{ProjectName}",
                  "{Config}",
                  "{Platform}",
                  "{Version}",
                  "{Build}",
                  "{Branch}",
                  "{ShortCommit}",
                  "{Date}",
                ].map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() =>
                      patchOc({ folderNamePattern: `${oc.folderNamePattern}${tok}` })
                    }
                    className="rounded-[5px] bg-[var(--window-background)] border border-[var(--divider)] px-[7px] py-[2px] font-mono-code text-[10px] text-[var(--label-secondary)] hover:text-[var(--profile-ink)] cursor-pointer"
                  >
                    {tok}
                  </button>
                ))}
              </div>
            </ForgeFieldLabel>

            <ForgeFieldLabel label="Cook incremental">
              <ForgeSelect
                value={uc.incrementalCook ? "inc" : "clean"}
                onChange={(e) =>
                  patchUc({ incrementalCook: e.target.value === "inc" })
                }
              >
                <option value="inc">
                  Ativado · Reutilizar intermediários compatíveis
                </option>
                <option value="clean">Desativado · Cook completo a cada execução</option>
              </ForgeSelect>
            </ForgeFieldLabel>
          </ForgeCard>

          {/* Card 2: Política de armazenamento */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Mantenha o espaço sob controle
            </h2>

            <div className="flex flex-col gap-[8px] py-[2px]">
              <ForgeKeyValue
                label="Usado pelas builds rastreadas"
                value={diskInfo ? formatBytes(diskInfo.trackedBuildsBytes) : "Calculando…"}
              />
              <ForgeKeyValue
                label="Espaço livre no volume"
                value={diskInfo ? formatBytes(diskInfo.freeBytes) : "Calculando…"}
              />
              <ForgeKeyValue
                label="Builds encontradas em disco"
                value={`${diskInfo?.items.length ?? 0} pasta(s)`}
              />
            </div>

            <ForgeFieldLabel label="Retenção automática após sucesso">
              <ForgeSelect
                value={oc.retentionPolicy}
                onChange={(e) =>
                  patchOc({
                    retentionPolicy: e.target.value as OutputRetentionPolicy,
                  })
                }
              >
                <option value="keep_last_n">Manter as últimas N builds locais</option>
                <option value="replace_previous">
                  Substituir build anterior (economia máxima)
                </option>
                <option value="keep_all">Manter todas as builds</option>
              </ForgeSelect>
            </ForgeFieldLabel>

            {oc.retentionPolicy === "keep_last_n" && (
              <ForgeFieldLabel label="Quantidade máxima de builds mantidas">
                <ForgeTextField
                  type="number"
                  min={1}
                  max={50}
                  value={oc.keepLastCount}
                  onChange={(e) =>
                    patchOc({ keepLastCount: Math.max(1, Number(e.target.value) || 1) })
                  }
                />
              </ForgeFieldLabel>
            )}

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              Builds fixadas no histórico e a última build válida são preservadas
              contra exclusão automática.
            </p>
          </ForgeCard>

          {/* Card 3: Compactar ao concluir */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Compactar ao concluir
            </h2>

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">
                Gerar arquivo .zip automaticamente
              </span>
              <ForgeSwitch
                checked={oc.createZip}
                onChange={(v) => patchOc({ createZip: v })}
              />
            </div>

            <ForgeFieldLabel label="Nome do arquivo .zip">
              <ForgeTextField
                value={oc.zipNamePattern}
                onChange={(e) => patchOc({ zipNamePattern: e.target.value })}
                placeholder="{FolderName}.zip"
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label="Destino do .zip (vazio = mesma pasta raiz)"
              hint={previewZipPath ? `Prévia ZIP: ${previewZipPath}` : undefined}
            >
              <ForgeTextField
                value={oc.zipOutputDir}
                onChange={(e) => patchOc({ zipOutputDir: e.target.value })}
                placeholder="Mesma pasta de saída"
                actionLabel="Procurar…"
                onAction={onPickZipDir}
              />
            </ForgeFieldLabel>

            <ForgeKeyValue label="Pasta original" value="Sempre preservada" />

            <div className="flex items-center gap-[8px]">
              <ForgeButton
                disabled={isRunning || !previewOutDir}
                onClick={onRunZipOnly}
              >
                Compactar pasta existente agora
              </ForgeButton>
            </div>
          </ForgeCard>

          {/* Card 4: Prévia de limpeza */}
          <ForgeCard className="flex flex-col gap-[12px] justify-between">
            <div className="flex flex-col gap-[10px]">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                Limpeza e armazenamento local
              </h2>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                {removableCount > 0
                  ? `${removableCount} ${
                      removableCount === 1
                        ? "pasta antiga disponível"
                        : "pastas antigas disponíveis"
                    } para revisão e limpeza manual. Histórico e logs serão sempre mantidos.`
                  : "Nenhuma build descartável acumulada no momento."}
              </p>
              <ForgeStatusBadge tone={diskInfo && diskInfo.freeBytes < 50 * 1024 ** 3 ? "yellow" : "accent"}>
                {diskInfo
                  ? `${formatBytes(diskInfo.freeBytes)} livres em ${diskInfo.rootPath}`
                  : "Verificando volume…"}
              </ForgeStatusBadge>
            </div>

            <div className="flex flex-wrap items-center gap-[8px]">
              <ForgeButton onClick={onOpenCleanupModal}>
                Revisar builds armazenadas…
              </ForgeButton>
              <ForgeButton
                disabled={!oc.outputRootDir}
                onClick={() => void api.openFolderInExplorer(oc.outputRootDir)}
              >
                Abrir pasta no Explorer
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        <ForgeCallout tone="accent">
          O ZIP é adicional: a pasta original da build nunca é apagada ao compactar.
        </ForgeCallout>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton onClick={() => onNavigate("unreal")}>Voltar</ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("steam")}>
          Configurar Steam
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};
