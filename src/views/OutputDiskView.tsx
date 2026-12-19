import React, { useMemo, useRef, useState } from "react";
import { AlertTriangle, XCircle } from "lucide-react";
import { useI18n } from "../i18n";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import type {
  ArtifactCleanupResult,
  BuildHistoryEntry,
  BuildProfile,
  DiskVolumeInfo,
  GlobalSettings,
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
import { OutputStructureConfigurator } from "../components/OutputStructureConfigurator";
import type { ConfigLayoutPreview } from "../app/hooks/useLivePreviews";
import {
  formatReadablePath,
  validateOutputPattern,
  validateRootDirectoryInput,
  ZIP_OUTPUT_TOKENS,
} from "../utils/outputPattern";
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
  const { t, lang } = useI18n();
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
        {t("ARMAZENAMENTO", "STORAGE")} / {profileName.toUpperCase()}
      </span>
      <h2 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
        {t(
          `Liberar ${formatBytes(totalToFree, lang)} de espaço?`,
          `Free ${formatBytes(totalToFree, lang)} of disk space?`
        )}
      </h2>
      <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
        {t(
          "A limpeza remove somente os artefatos locais selecionados (pastas e ZIPs). Esta ação não pode ser desfeita.",
          "Cleanup removes only the selected local artifacts (folders and ZIP files). This action cannot be undone."
        )}
      </p>

      <ForgeCard className="flex flex-col gap-[10px] max-h-[240px] overflow-y-auto">
        {items.length === 0 && (
          <p className="text-[12px] text-[var(--label-secondary)]">
            {t(
              "Nenhuma pasta de build encontrada no disco para este volume.",
              "No build folders found on disk for this drive."
            )}
          </p>
        )}

        {items.map((it) => {
          const isProtected = it.pinned || it.historyId === latestSuccessfulId;
          const badgeText = it.pinned
            ? t("Fixada", "Pinned")
            : it.historyId === latestSuccessfulId
            ? t("Em uso", "In use")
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
                {isProtected ? t("Preservada", "Preserved") : formatBytes(it.sizeBytes, lang)}
              </span>
            </div>
          );
        })}
      </ForgeCard>

      <ForgeCallout tone="accent">
        {t(
          "O histórico, os logs e as builds enviadas à Steam não serão removidos.",
          "Build history, logs, and builds already uploaded to Steam will not be removed."
        )}
      </ForgeCallout>

      {removableItems.length > 0 && (
        <ForgeCheckbox
          checked={understood}
          onChange={setUnderstood}
          label={t(
            "Entendo que as pastas e os ZIPs selecionados serão excluídos definitivamente.",
            "I understand that the selected folders and ZIP files will be permanently deleted."
          )}
        />
      )}

      {error && <ForgeCallout tone="red">{error}</ForgeCallout>}

      <div className="flex items-center justify-end gap-[10px] pt-[4px]">
        <ForgeButton onClick={onClose}>{t("Manter arquivos", "Keep files")}</ForgeButton>
        <ForgeButton
          variant="danger"
          disabled={cleaning || selectedIds.length === 0 || !understood}
          onClick={() => void handleConfirm()}
        >
          {cleaning
            ? t("Excluindo…", "Deleting…")
            : t(
                `Excluir ${selectedIds.length} ${
                  selectedIds.length === 1 ? "build local" : "builds locais"
                }`,
                `Delete ${selectedIds.length} local ${
                  selectedIds.length === 1 ? "build" : "builds"
                }`
              )}
        </ForgeButton>
      </div>
    </ForgeModal>
  );
};

export const OutputDiskView: React.FC<{
  profile: BuildProfile;
  settings: GlobalSettings;
  previewRootDir: string;
  previewGroupDir: string | null;
  previewOutDir: string;
  previewZipPath: string;
  previewConfigLayouts?: ConfigLayoutPreview[];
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
  settings,
  previewRootDir,
  previewGroupDir,
  previewOutDir,
  previewZipPath,
  previewConfigLayouts,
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
  const { t, lang } = useI18n();
  const oc = profile.outputConfig;
  const uc = profile.unrealConfig;

  const organizeBuilds = Boolean(oc.organizeBuilds);
  const deleteFolderAfterZip = oc.deleteFolderAfterZip !== false;
  const cursorPosRef = useRef<Partial<Record<"zipNamePattern", { start: number; end: number }>>>({});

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

  const trackCursor = (field: "zipNamePattern", el: HTMLInputElement) => {
    cursorPosRef.current[field] = {
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
    };
  };

  const insertTokenInto = (field: "zipNamePattern", currentVal: string, token: string) => {
    const sel = cursorPosRef.current[field];
    if (sel && sel.start >= 0 && sel.start <= currentVal.length) {
      const next =
        currentVal.slice(0, sel.start) + token + currentVal.slice(sel.end);
      cursorPosRef.current[field] = {
        start: sel.start + token.length,
        end: sel.start + token.length,
      };
      patchOc({ [field]: next });
    } else {
      patchOc({ [field]: `${currentVal}${token}` });
    }
  };

  const zipNameIssues = useMemo(
    () => validateOutputPattern(oc.zipNamePattern, "zip"),
    [oc.zipNamePattern]
  );
  const zipDirIssues = useMemo(
    () => validateRootDirectoryInput(oc.zipOutputDir),
    [oc.zipOutputDir]
  );

  const removableCount = (diskInfo?.items ?? []).filter(
    (it) => !it.pinned && it.historyId !== history.find((h) => h.status === "success")?.id
  ).length;

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "WORKSPACE   /   SAÍDA E ARMAZENAMENTO",
          "WORKSPACE   /   OUTPUT & STORAGE"
        )}
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
          {/* Card 1 */}
          <ForgeCard className="flex flex-col gap-[14px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Onde sua build vai morar", "Where your build will live")}
            </h2>

            <OutputStructureConfigurator
              profile={profile}
              settings={settings}
              previewRootDir={previewRootDir}
              previewGroupDir={previewGroupDir}
              previewOutDir={previewOutDir}
              previewZipPath={previewZipPath}
              previewConfigLayouts={previewConfigLayouts}
              onChangeOutputConfig={patchOc}
              onPickOutputRoot={onPickOutputRoot}
              defaultExpanded={true}
              showZipCheckbox={false}
            />

            <ForgeFieldLabel label={t("Cook incremental", "Incremental cook")}>
              <ForgeSelect
                value={uc.incrementalCook ? "inc" : "clean"}
                onChange={(e) =>
                  patchUc({ incrementalCook: e.target.value === "inc" })
                }
              >
                <option value="inc">
                  {t(
                    "Ativado · Reutilizar intermediários compatíveis",
                    "Enabled · Reuse compatible intermediate files"
                  )}
                </option>
                <option value="clean">
                  {t(
                    "Desativado · Cook completo a cada execução",
                    "Disabled · Clean cook every run"
                  )}
                </option>
              </ForgeSelect>
            </ForgeFieldLabel>
          </ForgeCard>

          {/* Card 2 */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Mantenha o espaço sob controle", "Keep disk usage under control")}
            </h2>

            <div className="flex flex-col gap-[8px] py-[2px]">
              <ForgeKeyValue
                label={t("Usado pelas builds rastreadas", "Used by tracked builds")}
                value={
                  diskInfo
                    ? formatBytes(diskInfo.trackedBuildsBytes, lang)
                    : t("Calculando…", "Calculating…")
                }
              />
              <ForgeKeyValue
                label={t("Espaço livre no volume", "Free space on drive")}
                value={
                  diskInfo
                    ? formatBytes(diskInfo.freeBytes, lang)
                    : t("Calculando…", "Calculating…")
                }
              />
              <ForgeKeyValue
                label={t("Builds encontradas em disco", "Builds found on disk")}
                value={t(
                  `${diskInfo?.items.length ?? 0} pasta(s)`,
                  `${diskInfo?.items.length ?? 0} folder(s)`
                )}
              />
            </div>

            <ForgeFieldLabel
              label={t("Retenção automática após sucesso", "Auto retention after success")}
            >
              <ForgeSelect
                value={oc.retentionPolicy}
                onChange={(e) =>
                  patchOc({
                    retentionPolicy: e.target.value as OutputRetentionPolicy,
                  })
                }
              >
                <option value="keep_last_n">
                  {t("Manter as últimas N builds locais", "Keep the last N local builds")}
                </option>
                <option value="replace_previous">
                  {t(
                    "Substituir build anterior (economia máxima)",
                    "Replace previous build (maximum space saving)"
                  )}
                </option>
                <option value="keep_all">
                  {t("Manter todas as builds", "Keep all builds")}
                </option>
              </ForgeSelect>
            </ForgeFieldLabel>

            {oc.retentionPolicy === "keep_last_n" && (
              <ForgeFieldLabel
                label={t("Quantidade máxima de builds mantidas", "Max builds to keep")}
              >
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
              {t(
                "Builds fixadas no histórico e a última build válida são preservadas contra exclusão automática.",
                "Builds pinned in history and the latest valid build are always protected from auto-cleanup."
              )}
            </p>
          </ForgeCard>

          {/* Card 3 */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Compactar ao concluir", "Compress after build")}
            </h2>

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">
                {t("Gerar arquivo .zip automaticamente", "Automatically create .zip archive")}
              </span>
              <ForgeSwitch
                checked={oc.createZip}
                onChange={(v) => patchOc({ createZip: v })}
              />
            </div>

            {oc.createZip && (
              <div className="flex items-center justify-between gap-[10px]">
                <span className="text-[12px] text-[var(--label-secondary)]">
                  {t(
                    "Apagar pasta descompactada após gerar .zip (economiza espaço)",
                    "Delete uncompressed folder after zipping (saves disk space)"
                  )}
                </span>
                <ForgeSwitch
                  checked={deleteFolderAfterZip}
                  onChange={(v) => patchOc({ deleteFolderAfterZip: v })}
                />
              </div>
            )}

            <ForgeFieldLabel label={t("Nome do arquivo .zip", ".zip filename pattern")}>
              <ForgeTextField
                value={oc.zipNamePattern}
                onFocus={(e) => trackCursor("zipNamePattern", e.currentTarget)}
                onSelect={(e) => trackCursor("zipNamePattern", e.currentTarget)}
                onKeyUp={(e) => trackCursor("zipNamePattern", e.currentTarget)}
                onClick={(e) => trackCursor("zipNamePattern", e.currentTarget)}
                onChange={(e) => {
                  trackCursor("zipNamePattern", e.currentTarget);
                  patchOc({ zipNamePattern: e.target.value });
                }}
                placeholder="{FolderName}.zip"
              />
            </ForgeFieldLabel>

            <div className="flex flex-wrap gap-[6px]">
              {ZIP_OUTPUT_TOKENS.map((item) => (
                <button
                  key={item.token}
                  type="button"
                  title={lang === "en" ? item.descEn : item.descPt}
                  onClick={() =>
                    insertTokenInto("zipNamePattern", oc.zipNamePattern, item.token)
                  }
                  className="rounded-[8px] bg-[var(--fill-tertiary)] border border-[var(--divider)] px-[8px] py-[3px] font-mono-code text-[10px] leading-[14px] text-[var(--label-secondary)] hover:text-[var(--profile-ink)] cursor-pointer transition-colors"
                >
                  {item.token}
                </button>
              ))}
            </div>

            {zipNameIssues.map((iss, idx) => (
              <div
                key={`zname-${idx}`}
                className={`rounded-[8px] border px-[10px] py-[7px] flex items-start gap-[8px] text-[11.5px] leading-[15px] ${
                  iss.severity === "error"
                    ? "bg-[var(--tint-red)] border-[var(--red)]/35 text-[var(--red)]"
                    : "bg-[var(--tint-yellow)] border-[var(--yellow)]/35 text-[var(--yellow)]"
                }`}
              >
                {iss.severity === "error" ? (
                  <XCircle className="w-[14px] h-[14px] shrink-0 mt-[1px]" />
                ) : (
                  <AlertTriangle className="w-[14px] h-[14px] shrink-0 mt-[1px]" />
                )}
                <span>{lang === "en" ? iss.messageEn : iss.messagePt}</span>
              </div>
            ))}

            <ForgeFieldLabel
              label={
                organizeBuilds
                  ? t(
                      "Destino do .zip (vazio = dentro da pasta da build)",
                      ".zip destination (empty = inside organized build folder)"
                    )
                  : t(
                      "Destino do .zip (vazio = mesma pasta raiz)",
                      ".zip destination (empty = same output root)"
                    )
              }
              hint={
                previewZipPath
                  ? `${t("Prévia ZIP", "ZIP preview")}: ${formatReadablePath(previewZipPath).shortDisplay}`
                  : undefined
              }
            >
              <ForgeTextField
                value={oc.zipOutputDir}
                onChange={(e) => patchOc({ zipOutputDir: e.target.value })}
                placeholder={
                  organizeBuilds
                    ? t(
                        "Dentro da pasta organizada da build",
                        "Inside organized build folder"
                      )
                    : t("Mesma pasta de saída", "Same output directory")
                }
                actionLabel={t("Procurar…", "Browse…")}
                onAction={onPickZipDir}
              />
            </ForgeFieldLabel>

            {zipDirIssues.map((iss, idx) => (
              <div
                key={`zdir-${idx}`}
                className="rounded-[8px] border bg-[var(--tint-red)] border-[var(--red)]/35 text-[var(--red)] px-[10px] py-[7px] flex items-start gap-[8px] text-[11.5px] leading-[15px]"
              >
                <XCircle className="w-[14px] h-[14px] shrink-0 mt-[1px]" />
                <span>{lang === "en" ? iss.messageEn : iss.messagePt}</span>
              </div>
            ))}

            {oc.zipOutputDir.trim() && (
              <div>
                <ForgeButton
                  size="sm"
                  onClick={() => patchOc({ zipOutputDir: "" })}
                >
                  {organizeBuilds
                    ? t("Salvar .zip dentro da pasta da build", "Save .zip inside build folder")
                    : t("Usar pasta raiz padrão", "Use default root directory")}
                </ForgeButton>
              </div>
            )}

            <ForgeKeyValue
              label={t("Pasta descompactada", "Uncompressed folder")}
              value={
                oc.createZip && deleteFolderAfterZip
                  ? t("Apagada após gerar .zip", "Deleted after .zip")
                  : t("Preservada em disco", "Kept on disk")
              }
            />

            <div className="flex items-center gap-[8px]">
              <ForgeButton
                disabled={isRunning || !previewOutDir}
                onClick={onRunZipOnly}
              >
                {t("Compactar pasta existente agora", "Zip existing folder now")}
              </ForgeButton>
            </div>
          </ForgeCard>

          {/* Card 4 */}
          <ForgeCard className="flex flex-col gap-[12px] justify-between">
            <div className="flex flex-col gap-[10px] min-w-0">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("Limpeza e armazenamento local", "Cleanup and local storage")}
              </h2>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                {removableCount > 0
                  ? t(
                      `${removableCount} ${
                        removableCount === 1
                          ? "pasta antiga disponível"
                          : "pastas antigas disponíveis"
                      } para revisão e limpeza manual. Histórico e logs serão sempre mantidos.`,
                      `${removableCount} older ${
                        removableCount === 1 ? "folder available" : "folders available"
                      } for manual review and cleanup. History and logs are always kept.`
                    )
                  : t(
                      "Nenhuma build descartável acumulada no momento.",
                      "No disposable local builds accumulated right now."
                    )}
              </p>
              <ForgeStatusBadge
                className="self-start"
                tone={diskInfo && diskInfo.freeBytes < 50 * 1024 ** 3 ? "yellow" : "accent"}
              >
                {diskInfo
                  ? t(
                      `${formatBytes(diskInfo.freeBytes, lang)} livres em ${diskInfo.rootPath}`,
                      `${formatBytes(diskInfo.freeBytes, lang)} free on ${diskInfo.rootPath}`
                    )
                  : t("Verificando volume…", "Checking drive…")}
              </ForgeStatusBadge>
            </div>

            <div className="flex flex-wrap items-center gap-[8px]">
              <ForgeButton onClick={onOpenCleanupModal}>
                {t("Revisar builds armazenadas…", "Review stored builds…")}
              </ForgeButton>
              <ForgeButton
                disabled={!oc.outputRootDir}
                onClick={() => void api.openFolderInExplorer(oc.outputRootDir)}
              >
                {t("Abrir pasta no Explorer", "Open folder in Explorer")}
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        <ForgeCallout tone="accent">
          {oc.createZip && deleteFolderAfterZip
            ? t(
                "Modo economia de espaço ativo: após concluir a build, o upload (Steam/Drive) e a compactação, a pasta descompactada é removida e apenas o arquivo .zip fica salvo.",
                "Space-saving mode active: after the build, uploads (Steam/Drive), and zipping complete, the uncompressed folder is removed and only the .zip stays on disk."
              )
            : t(
                "A pasta original da build será mantida junto ao arquivo .zip. Ative a remoção pós-ZIP acima para economizar espaço.",
                "The original build folder will be kept alongside the .zip archive. Enable post-ZIP cleanup above to save disk space."
              )}
        </ForgeCallout>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={() => onNavigate("unreal")}>
          {t("Voltar", "Back")}
        </ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("steam")}>
          {t("Configurar Steam", "Configure Steam")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};
