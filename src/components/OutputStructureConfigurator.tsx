import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Cloud,
  Copy,
  Edit3,
  FileArchive,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderTree,
  HardDrive,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import { useI18n } from "../i18n";
import {
  DEFAULT_OUTPUT_CHANNELS,
  type BuildProfile,
  type GlobalSettings,
  type OutputDateFormat,
  type OutputPlatformFormat,
  type OutputPreset,
} from "../types/models";
import {
  extractRelativeSegments,
  FOLDER_OUTPUT_TOKENS,
  formatReadablePath,
  validateOutputPattern,
  validateRootDirectoryInput,
  ZIP_OUTPUT_TOKENS,
  type PatternValidationIssue,
} from "../utils/outputPattern";
import { api } from "../api/tauri";
import type { ConfigLayoutPreview } from "../app/hooks/useLivePreviews";
import { getSelectedConfigurations } from "../utils/buildConfigurations";
import { ForgeCheckbox } from "./ForgeUI";

type PatternFieldKey = "organizationPattern" | "folderNamePattern" | "zipNamePattern";

export interface OutputStructureConfiguratorProps {
  profile: BuildProfile;
  settings?: GlobalSettings | null;
  previewRootDir: string;
  previewGroupDir: string | null;
  previewOutDir: string;
  previewZipPath: string;
  previewConfigLayouts?: ConfigLayoutPreview[];
  onChangeOutputConfig: (partial: Partial<BuildProfile["outputConfig"]>) => void;
  onPickOutputRoot: () => void;
  /** Opens the pattern & token editor immediately instead of collapsing it behind a button. */
  defaultExpanded?: boolean;
  /** Hides the root folder selector when the parent already renders destination controls. */
  hideRootInput?: boolean;
  showZipCheckbox?: boolean;
  onShowToast?: (msg: string) => void;
}

export const OutputStructureConfigurator: React.FC<OutputStructureConfiguratorProps> = ({
  profile,
  settings,
  previewRootDir,
  previewGroupDir,
  previewOutDir,
  previewZipPath,
  previewConfigLayouts,
  onChangeOutputConfig,
  onPickOutputRoot,
  defaultExpanded = false,
  hideRootInput = false,
  showZipCheckbox = true,
  onShowToast,
}) => {
  const { t, lang } = useI18n();
  const oc = profile.outputConfig;

  const isGoogleDrive = oc.cloudTarget?.mode === "google_drive";
  const usesAutoTempStaging = isGoogleDrive && Boolean(oc.cloudTarget?.deleteLocalAfterUpload);
  const deleteFolderAfterZip = oc.deleteFolderAfterZip !== false;
  const producesZip = Boolean(oc.createZip) || isGoogleDrive;
  const isZipOnlyTree = isGoogleDrive || (Boolean(oc.createZip) && deleteFolderAfterZip);

  const organizeBuilds = Boolean(oc.organizeBuilds);
  const organizationPattern =
    oc.organizationPattern ?? "{Date}-{Platform}-v{Version}-{Stage}";
  const folderNamePattern = oc.folderNamePattern ?? "{ProjectName}";
  const zipNamePattern =
    oc.zipNamePattern ??
    "{ProjectName}_{Platform}_{Config}_v{Version}-{Stage}_b{Build}";
  const dateFormat: OutputDateFormat = oc.dateFormat ?? "dd_mm_yyyy";
  const platformFormat: OutputPlatformFormat = oc.platformFormat ?? "unreal";

  const [layoutPresets, setLayoutPresets] = useState<OutputPreset[]>([]);
  const [editingRoot, setEditingRoot] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(defaultExpanded);
  const [copiedPath, setCopiedPath] = useState(false);
  const [activeField, setActiveField] = useState<PatternFieldKey>(
    organizeBuilds ? "organizationPattern" : producesZip ? "zipNamePattern" : "folderNamePattern"
  );

  useEffect(() => {
    let alive = true;
    api
      .listOutputPresets()
      .then((presets) => {
        if (alive) setLayoutPresets(presets);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const channel = oc.channel ?? "";
  const channelOptions = useMemo(() => {
    const configured = settings?.outputChannels?.length
      ? settings.outputChannels
      : DEFAULT_OUTPUT_CHANNELS;
    return channel && !configured.includes(channel) ? [...configured, channel] : configured;
  }, [settings?.outputChannels, channel]);

  const usesChannelToken = useMemo(() => {
    const all = `${organizationPattern} ${folderNamePattern} ${zipNamePattern}`.toLowerCase();
    return all.includes("{channel}");
  }, [organizationPattern, folderNamePattern, zipNamePattern]);

  const storageTargets = settings?.storageTargets ?? [];
  const selectedTargetIds = oc.storageTargetIds ?? [];
  const toggleStorageTarget = (id: string) =>
    onChangeOutputConfig({
      storageTargetIds: selectedTargetIds.includes(id)
        ? selectedTargetIds.filter((x) => x !== id)
        : [...selectedTargetIds, id],
    });

  const isPresetActive = (preset: OutputPreset) =>
    organizeBuilds === preset.organizeBuilds &&
    (!preset.organizeBuilds || organizationPattern === preset.organizationPattern) &&
    folderNamePattern === preset.folderNamePattern &&
    zipNamePattern === preset.zipNamePattern;

  const applyLayoutPreset = (preset: OutputPreset) => {
    setActiveField(
      preset.organizeBuilds
        ? "organizationPattern"
        : producesZip
        ? "zipNamePattern"
        : "folderNamePattern"
    );
    onChangeOutputConfig({
      organizeBuilds: preset.organizeBuilds,
      ...(preset.organizeBuilds ? { organizationPattern: preset.organizationPattern } : {}),
      folderNamePattern: preset.folderNamePattern,
      zipNamePattern: preset.zipNamePattern,
    });
  };

  const cursorRef = useRef<
    Partial<Record<PatternFieldKey, { start: number; end: number }>>
  >({});

  const localRootRaw = oc.outputRootDir.trim() || settings?.defaultBuildsRoot || "";
  const effectiveRootRaw = usesAutoTempStaging
    ? previewRootDir.trim()
    : localRootRaw || previewRootDir.trim();
  const readableRoot = useMemo(
    () => formatReadablePath(effectiveRootRaw),
    [effectiveRootRaw]
  );
  const readableLocalCopyRoot = useMemo(
    () => formatReadablePath(localRootRaw || previewRootDir.trim()),
    [localRootRaw, previewRootDir]
  );

  const cloudRootLabel = useMemo(() => {
    const label = oc.cloudTarget?.folderPathLabel?.trim();
    if (label) return label;
    const drive = oc.cloudTarget?.driveName?.trim();
    if (drive) return drive;
    return t("Google Drive (selecione uma pasta acima)", "Google Drive (pick a folder above)");
  }, [oc.cloudTarget?.folderPathLabel, oc.cloudTarget?.driveName, t]);

  const effectiveActiveField: PatternFieldKey =
    activeField === "organizationPattern" && !organizeBuilds
      ? producesZip
        ? "zipNamePattern"
        : "folderNamePattern"
      : activeField === "zipNamePattern" && !producesZip
      ? organizeBuilds
        ? "organizationPattern"
        : "folderNamePattern"
      : activeField;

  const trackCursor = (field: PatternFieldKey, el: HTMLInputElement) => {
    cursorRef.current[field] = {
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
    };
  };

  const getFieldValue = (field: PatternFieldKey): string => {
    if (field === "organizationPattern") return organizationPattern;
    if (field === "zipNamePattern") return zipNamePattern;
    return folderNamePattern;
  };

  const insertAtCursor = (field: PatternFieldKey, textToInsert: string) => {
    const current = getFieldValue(field);
    const sel = cursorRef.current[field];
    if (sel && sel.start >= 0 && sel.start <= current.length) {
      const next =
        current.slice(0, sel.start) + textToInsert + current.slice(sel.end);
      cursorRef.current[field] = {
        start: sel.start + textToInsert.length,
        end: sel.start + textToInsert.length,
      };
      onChangeOutputConfig({ [field]: next });
    } else {
      onChangeOutputConfig({ [field]: `${current}${textToInsert}` });
    }
  };

  const rootIssues = useMemo(
    () => (usesAutoTempStaging ? [] : validateRootDirectoryInput(oc.outputRootDir)),
    [usesAutoTempStaging, oc.outputRootDir]
  );
  const orgIssues = useMemo(
    () =>
      organizeBuilds
        ? validateOutputPattern(organizationPattern, "folder")
        : [],
    [organizeBuilds, organizationPattern]
  );
  const folderIssues = useMemo(
    () => validateOutputPattern(folderNamePattern, "folder"),
    [folderNamePattern]
  );
  const zipIssues = useMemo(
    () => (producesZip ? validateOutputPattern(zipNamePattern, "zip") : []),
    [producesZip, zipNamePattern]
  );

  const activeFieldIssues: PatternValidationIssue[] = useMemo(() => {
    if (effectiveActiveField === "organizationPattern") return orgIssues;
    if (effectiveActiveField === "zipNamePattern") return zipIssues;
    return folderIssues;
  }, [effectiveActiveField, orgIssues, folderIssues, zipIssues]);

  const anyIssueCount =
    rootIssues.length + orgIssues.length + folderIssues.length + zipIssues.length;

  const resolvedRootForTree = previewRootDir || effectiveRootRaw;
  const groupSegments = useMemo(
    () =>
      organizeBuilds && previewGroupDir
        ? extractRelativeSegments(previewGroupDir, resolvedRootForTree)
        : [],
    [organizeBuilds, previewGroupDir, resolvedRootForTree]
  );
  const folderSegments = useMemo(() => {
    const base =
      organizeBuilds && previewGroupDir ? previewGroupDir : resolvedRootForTree;
    return previewOutDir ? extractRelativeSegments(previewOutDir, base) : [];
  }, [organizeBuilds, previewGroupDir, previewOutDir, resolvedRootForTree]);

  const zipDisplay = useMemo(() => {
    if (!producesZip || !previewZipPath) {
      return {
        insideTree: false,
        relParts: [] as string[],
        fileName: "",
        full: "",
      };
    }
    const base =
      organizeBuilds && previewGroupDir ? previewGroupDir : resolvedRootForTree;
    const rel = extractRelativeSegments(previewZipPath, base);
    const inside =
      Boolean(base) &&
      previewZipPath
        .toLowerCase()
        .startsWith(base.replace(/[\\/]+$/, "").toLowerCase());
    const fileName =
      previewZipPath.split(/[\\/]/).filter(Boolean).pop() ?? previewZipPath;
    return { insideTree: inside, relParts: rel, fileName, full: previewZipPath };
  }, [producesZip, previewZipPath, organizeBuilds, previewGroupDir, resolvedRootForTree]);

  // Nested subfolders that sit between the root/group and the zip file (e.g. when flat folder pattern uses "/").
  const extraZipParentFolders = useMemo(() => {
    if (!isZipOnlyTree || !zipDisplay.insideTree || zipDisplay.relParts.length <= 1) {
      return [] as string[];
    }
    return zipDisplay.relParts.slice(0, -1);
  }, [isZipOnlyTree, zipDisplay]);

  const visibleTokens =
    effectiveActiveField === "zipNamePattern"
      ? ZIP_OUTPUT_TOKENS
      : FOLDER_OUTPUT_TOKENS;

  const handleCopyFullPath = async () => {
    if (!effectiveRootRaw) return;
    try {
      await navigator.clipboard.writeText(effectiveRootRaw);
      setCopiedPath(true);
      onShowToast?.(t("Caminho completo copiado!", "Full path copied!"));
      window.setTimeout(() => setCopiedPath(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const zipBadgeLabel = useMemo(() => {
    if (isGoogleDrive) {
      return oc.createZip
        ? t("enviado ao Drive", "uploaded to Drive")
        : t("zip automático no Drive", "auto-zipped to Drive");
    }
    if (deleteFolderAfterZip) {
      return t("somente .zip · pasta apagada", ".zip only · folder deleted");
    }
    return t("compactado", "archived");
  }, [isGoogleDrive, oc.createZip, deleteFolderAfterZip, t]);

  const showFolderNodeInTree = !isZipOnlyTree;
  const showZipNodeInTree = producesZip && Boolean(zipDisplay.full);
  const selectedConfigs = useMemo(
    () => getSelectedConfigurations(profile.unrealConfig),
    [profile.unrealConfig]
  );

  const multiPreviewEntries = useMemo(() => {
    if (selectedConfigs.length <= 1 || !previewConfigLayouts || previewConfigLayouts.length <= 1) {
      return [];
    }
    return previewConfigLayouts.map(({ configuration, layout }) => {
      const root = layout.rootDir || resolvedRootForTree;
      const grpSegs =
        organizeBuilds && layout.groupDir
          ? extractRelativeSegments(layout.groupDir, root)
          : [];
      const base = organizeBuilds && layout.groupDir ? layout.groupDir : root;
      const fldSegs = layout.outputDir ? extractRelativeSegments(layout.outputDir, base) : [];
      const zRel = layout.zipPath ? extractRelativeSegments(layout.zipPath, base) : [];
      const zInside =
        Boolean(base) &&
        Boolean(layout.zipPath) &&
        layout.zipPath
          .toLowerCase()
          .startsWith(base.replace(/[\\/]+$/, "").toLowerCase());
      const zFileName =
        layout.zipPath.split(/[\\/]/).filter(Boolean).pop() ?? layout.zipPath;
      return {
        configuration,
        groupKey: grpSegs.join("/"),
        groupSegs: grpSegs,
        folderSegs: fldSegs,
        zipRelParts: zRel,
        zipInsideTree: zInside,
        zipFileName: zFileName,
        zipFull: layout.zipPath,
      };
    });
  }, [selectedConfigs.length, previewConfigLayouts, resolvedRootForTree, organizeBuilds]);

  const multiSharesGroup =
    multiPreviewEntries.length > 1 &&
    multiPreviewEntries.every((e) => e.groupKey === multiPreviewEntries[0].groupKey);

  return (
    <div className="flex flex-col gap-[10px]">
      {/* 1. Optional Local Root Selector (shown in standalone views, hidden when parent already shows it) */}
      {!hideRootInput && !usesAutoTempStaging && (
        <div className="flex flex-col gap-[6px]">
          <div className="flex items-center justify-between gap-[8px] flex-wrap">
            <div className="flex items-center gap-[7px]">
              <label className="text-[12px] font-medium text-[var(--label-secondary)]">
                {t("Pasta de Saída (Destino Raiz)", "Output Root Folder")}
              </label>
              {readableRoot.providerLabel && (
                <span className="px-[7px] py-[1px] rounded-full bg-[var(--fill-primary)] border border-[var(--divider)] text-[10.5px] font-semibold text-[var(--profile-ink)]">
                  {readableRoot.providerLabel}
                </span>
              )}
            </div>
            {readableRoot.fullPath && (
              <div className="flex items-center gap-[4px]">
                <button
                  type="button"
                  onClick={() => void handleCopyFullPath()}
                  title={t("Copiar caminho completo real", "Copy full real path")}
                  className="h-[22px] px-[7px] rounded-[6px] hover:bg-[var(--fill-hover)] text-[10.5px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] flex items-center gap-[4px] cursor-pointer transition-colors"
                >
                  {copiedPath ? (
                    <Check className="w-[11px] h-[11px] text-[var(--green)]" />
                  ) : (
                    <Copy className="w-[11px] h-[11px]" />
                  )}
                  <span>{copiedPath ? t("Copiado", "Copied") : t("Copiar", "Copy")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void api.openFolderInExplorer(readableRoot.fullPath)}
                  title={t("Abrir pasta raiz no Explorer", "Open root folder in Explorer")}
                  className="h-[22px] px-[7px] rounded-[6px] hover:bg-[var(--fill-hover)] text-[10.5px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] flex items-center gap-[4px] cursor-pointer transition-colors"
                >
                  <FolderOpen className="w-[11px] h-[11px]" />
                  <span>Explorer</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-[7px]">
            {editingRoot ? (
              <input
                type="text"
                autoFocus
                value={oc.outputRootDir}
                onChange={(e) => onChangeOutputConfig({ outputRootDir: e.target.value })}
                onBlur={() => setEditingRoot(false)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === "Escape") {
                    setEditingRoot(false);
                  }
                }}
                placeholder={settings?.defaultBuildsRoot || "C:\\UnrealBuilds"}
                className={`flex-1 h-[38px] px-[11px] rounded-[10px] border bg-[var(--fill-primary)] text-[12px] font-mono text-[var(--label-primary)] outline-none min-w-0 ${
                  rootIssues.some((i) => i.severity === "error")
                    ? "border-[var(--red)]"
                    : "border-[var(--profile-border)]"
                }`}
              />
            ) : (
              <div
                onClick={() => setEditingRoot(true)}
                title={
                  readableRoot.fullPath
                    ? `${readableRoot.fullPath}\n\n(${t(
                        "Clique para editar o caminho",
                        "Click to edit path"
                      )})`
                    : t("Clique para digitar o caminho de saída", "Click to enter output path")
                }
                className={`flex-1 h-[38px] px-[11px] rounded-[10px] border bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] flex items-center justify-between gap-[8px] cursor-text min-w-0 transition-colors ${
                  rootIssues.some((i) => i.severity === "error")
                    ? "border-[var(--red)]"
                    : "border-[var(--divider)]"
                }`}
              >
                <div className="flex items-center gap-[7px] min-w-0 flex-1">
                  <Folder className="w-[14px] h-[14px] text-[var(--label-secondary)] shrink-0" />
                  {readableRoot.shortDisplay ? (
                    <span className="text-[12.5px] font-mono text-[var(--label-primary)] truncate">
                      {readableRoot.shortDisplay}
                    </span>
                  ) : (
                    <span className="text-[12px] text-[var(--label-secondary)] truncate">
                      {settings?.defaultBuildsRoot || "C:\\UnrealBuilds"}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingRoot(true);
                  }}
                  title={t("Editar caminho manualmente", "Edit raw path")}
                  className="h-[24px] w-[24px] rounded-[6px] hover:bg-[var(--fill-secondary)] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] cursor-pointer shrink-0"
                >
                  <Edit3 className="w-[12.5px] h-[12.5px]" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onPickOutputRoot}
              title={t("Procurar pasta de destino", "Browse output folder")}
              className="h-[38px] px-[11px] rounded-[10px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] flex items-center gap-[6px] text-[12px] font-medium text-[var(--label-primary)] cursor-pointer shrink-0 transition-colors"
            >
              <FolderOpen className="w-[14px] h-[14px] text-[var(--label-primary)]" />
              <span className="hidden sm:inline">{t("Alterar", "Browse")}</span>
            </button>

            {showZipCheckbox && (
              <label className="h-[38px] px-[10px] rounded-[10px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] flex items-center gap-[7px] text-[12px] font-medium text-[var(--label-primary)] cursor-pointer shrink-0 transition-colors">
                <input
                  type="checkbox"
                  checked={oc.createZip}
                  onChange={(e) => onChangeOutputConfig({ createZip: e.target.checked })}
                  className="accent-[var(--profile-ink)] w-[14px] h-[14px] cursor-pointer"
                />
                {t("Gerar .zip", "Zip")}
              </label>
            )}
          </div>

          {showZipCheckbox && oc.createZip && (
            <ForgeCheckbox
              checked={deleteFolderAfterZip}
              onChange={(v) => onChangeOutputConfig({ deleteFolderAfterZip: v })}
              label={t(
                "Apagar pasta descompactada após gerar .zip (mantém só o .zip para economizar espaço)",
                "Delete uncompressed folder after zipping (keeps .zip only to save disk space)"
              )}
            />
          )}

          {rootIssues.map((iss, idx) => (
            <IssueAlertBanner key={`root-${idx}`} issue={iss} />
          ))}
        </div>
      )}

      {/* 2. Live Preview + Preset Bar + Clean Pattern Editor */}
      <div className="rounded-[11px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[12px] flex flex-col gap-[10px]">
        <div className="flex items-center justify-between gap-[10px] flex-wrap">
          <div className="flex items-center gap-[7px] min-w-0">
            <FolderTree className="w-[14px] h-[14px] text-[var(--profile-ink)] shrink-0" />
            <span className="text-[12px] font-semibold text-[var(--label-primary)]">
              {t("Prévia e organização de nomes", "Output preview & naming")}
            </span>
            {selectedConfigs.length > 1 && (
              <span className="px-[6px] py-[1px] rounded-full bg-[var(--profile-tint)] border border-[var(--profile-accent)]/35 text-[10px] font-semibold text-[var(--profile-ink)]">
                {t(
                  `${selectedConfigs.length} configs em fila`,
                  `${selectedConfigs.length} configs queued`
                )}
              </span>
            )}
            {anyIssueCount > 0 && (
              <span className="px-[6px] py-[1px] rounded-full bg-[var(--tint-red)] border border-[var(--red)]/30 text-[10px] font-semibold text-[var(--red)]">
                {anyIssueCount}{" "}
                {anyIssueCount === 1
                  ? t("aviso", "warning")
                  : t("avisos", "warnings")}
              </span>
            )}
          </div>

          {!defaultExpanded && (
            <button
              type="button"
              onClick={() => setBuilderOpen((v) => !v)}
              className={`h-[26px] px-[9px] rounded-[7px] border text-[11px] font-medium flex items-center gap-[5px] cursor-pointer transition-colors ${
                builderOpen
                  ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                  : "border-[var(--divider)] bg-[var(--fill-primary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
              }`}
            >
              <SlidersHorizontal className="w-[11px] h-[11px]" />
              <span>
                {builderOpen
                  ? t("Fechar editor", "Close editor")
                  : t("Personalizar nomes e chaves {}", "Customize names & {} keys")}
              </span>
            </button>
          )}
        </div>

        {/* One-click layout presets */}
        {(layoutPresets.length > 0 || usesChannelToken) && (
          <div className="flex items-center justify-between gap-[8px] flex-wrap">
            {layoutPresets.length > 0 && (
              <div className="flex items-center gap-[5px] flex-wrap">
                <span className="text-[11px] text-[var(--label-secondary)] mr-[2px]">
                  {t("Modelo:", "Layout:")}
                </span>
                {layoutPresets.map((preset) => {
                  const active = isPresetActive(preset);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyLayoutPreset(preset)}
                      title={t(preset.descriptionPt, preset.descriptionEn)}
                      className={`rounded-[7px] border px-[8px] py-[3px] text-[10.5px] cursor-pointer transition-colors ${
                        active
                          ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                          : "border-[var(--divider)] bg-[var(--fill-primary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                      }`}
                    >
                      {t(preset.namePt, preset.nameEn)}
                    </button>
                  );
                })}
              </div>
            )}

            {usesChannelToken && !builderOpen && (
              <label className="flex items-center gap-[5px] text-[11px] font-medium text-[var(--label-secondary)]">
                {t("Canal:", "Channel:")}
                <select
                  value={channel}
                  onChange={(e) => onChangeOutputConfig({ channel: e.target.value })}
                  title={t("Usado pela chave {Channel}", "Used by the {Channel} key")}
                  className="h-[24px] px-[7px] rounded-[6px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[11px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)]"
                >
                  <option value="">{t("Nenhum (internal)", "None (internal)")}</option>
                  {channelOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}

        {storageTargets.length > 0 && (
          <div className="flex items-center gap-[5px] flex-wrap">
            <span className="text-[11px] font-medium text-[var(--label-secondary)] mr-[3px]">
              {t("Copiar também para:", "Also copy to:")}
            </span>
            {storageTargets.map((target) => {
              const selected = selectedTargetIds.includes(target.id);
              const TargetIcon = target.kind === "synced_folder" ? Cloud : HardDrive;
              return (
                <button
                  key={target.id}
                  type="button"
                  onClick={() => toggleStorageTarget(target.id)}
                  title={target.rootPath}
                  className={`rounded-[7px] border px-[8px] py-[3px] text-[10.5px] flex items-center gap-[5px] cursor-pointer transition-colors ${
                    selected
                      ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                      : "border-[var(--divider)] bg-[var(--fill-primary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                  } ${target.enabled ? "" : "opacity-50"}`}
                >
                  <TargetIcon className="w-[11px] h-[11px]" />
                  {target.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Live Tree Preview reflecting the REAL destination (Google Drive or Local PC) & ZIP-only mode */}
        <div className="rounded-[9px] border border-[var(--divider)] bg-[var(--fill-primary)]/75 px-[12px] py-[10px] flex flex-col gap-[4px] font-mono-code text-[11.5px] leading-[17px]">
          <div
            className="flex items-center justify-between gap-[8px] min-w-0"
            title={isGoogleDrive ? cloudRootLabel : readableRoot.fullPath}
          >
            <div className="flex items-center gap-[6px] min-w-0">
              {isGoogleDrive ? (
                <Cloud className="w-[13.5px] h-[13.5px] shrink-0 text-[var(--profile-ink)]" />
              ) : (
                <HardDrive className="w-[13px] h-[13px] shrink-0 text-[var(--label-secondary)]" />
              )}
              <span className="truncate font-semibold text-[var(--label-primary)]">
                {isGoogleDrive ? cloudRootLabel : readableRoot.shortDisplay || "…"}
              </span>
            </div>
            <span className="text-[10px] font-sans px-[6px] py-[1px] rounded-full border border-[var(--divider)] bg-[var(--fill-tertiary)] text-[var(--label-secondary)] shrink-0">
              {isGoogleDrive
                ? oc.cloudTarget?.isSharedDrive
                  ? t("Drive Compartilhado", "Shared Drive")
                  : "Google Drive"
                : t("PC Local", "Local PC")}
            </span>
          </div>

          {multiPreviewEntries.length > 1 ? (
            multiSharesGroup ? (
              <>
                {organizeBuilds &&
                  multiPreviewEntries[0].groupSegs.map((seg, idx) => (
                    <div
                      key={`mgrp-${idx}-${seg}`}
                      style={{ paddingLeft: `${(idx + 1) * 14}px` }}
                      className="flex items-center gap-[6px] text-[var(--profile-ink)] font-semibold min-w-0"
                    >
                      <span className="text-[var(--label-secondary)] font-normal shrink-0">
                        └─
                      </span>
                      <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                      <span className="truncate">{seg}</span>
                    </div>
                  ))}
                {multiPreviewEntries.map((entry, entryIdx) => {
                  const isLastEntry = entryIdx === multiPreviewEntries.length - 1;
                  const baseDepth =
                    (organizeBuilds ? entry.groupSegs.length : 0) + 1;
                  const branchChar = isLastEntry ? "└─" : "├─";
                  return (
                    <React.Fragment key={`mcfg-${entry.configuration}`}>
                      {showFolderNodeInTree && entry.folderSegs.length > 0 && (
                        <div
                          style={{ paddingLeft: `${baseDepth * 14}px` }}
                          className="flex items-center gap-[6px] text-[var(--label-primary)] min-w-0"
                        >
                          <span className="text-[var(--label-secondary)] shrink-0">
                            {isLastEntry && !showZipNodeInTree ? "└─" : "├─"}
                          </span>
                          <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--label-primary)]" />
                          <span className="truncate">{entry.folderSegs.join("\\")}</span>
                          <span className="text-[10px] font-sans text-[var(--label-secondary)] shrink-0">
                            ({entry.configuration})
                          </span>
                        </div>
                      )}
                      {showZipNodeInTree && entry.zipFull && (
                        <div
                          style={{ paddingLeft: `${baseDepth * 14}px` }}
                          className="flex items-center gap-[6px] text-[var(--label-primary)] min-w-0"
                        >
                          <span className="text-[var(--label-secondary)] shrink-0">
                            {branchChar}
                          </span>
                          <FileArchive className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                          <span className="truncate font-semibold">
                            {isGoogleDrive
                              ? entry.zipFileName
                              : entry.zipInsideTree
                              ? entry.zipRelParts.join("\\")
                              : formatReadablePath(entry.zipFull).shortDisplay}
                          </span>
                          <span className="text-[10px] font-sans text-[var(--label-secondary)] shrink-0">
                            ({entry.configuration} · {zipBadgeLabel})
                          </span>
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </>
            ) : (
              <>
                {multiPreviewEntries.map((entry) => (
                  <React.Fragment key={`msplit-${entry.configuration}`}>
                    {organizeBuilds &&
                      entry.groupSegs.map((seg, idx) => (
                        <div
                          key={`msgrp-${entry.configuration}-${idx}-${seg}`}
                          style={{ paddingLeft: `${(idx + 1) * 14}px` }}
                          className="flex items-center gap-[6px] text-[var(--profile-ink)] font-semibold min-w-0"
                        >
                          <span className="text-[var(--label-secondary)] font-normal shrink-0">
                            └─
                          </span>
                          <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                          <span className="truncate">{seg}</span>
                        </div>
                      ))}
                    {showFolderNodeInTree && entry.folderSegs.length > 0 && (
                      <div
                        style={{
                          paddingLeft: `${
                            ((organizeBuilds ? entry.groupSegs.length : 0) + 1) * 14
                          }px`,
                        }}
                        className="flex items-center gap-[6px] text-[var(--label-primary)] min-w-0"
                      >
                        <span className="text-[var(--label-secondary)] shrink-0">
                          {showZipNodeInTree ? "├─" : "└─"}
                        </span>
                        <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--label-primary)]" />
                        <span className="truncate">{entry.folderSegs.join("\\")}</span>
                        <span className="text-[10px] font-sans text-[var(--label-secondary)] shrink-0">
                          ({entry.configuration})
                        </span>
                      </div>
                    )}
                    {showZipNodeInTree && entry.zipFull && (
                      <div
                        style={{
                          paddingLeft: `${
                            ((organizeBuilds ? entry.groupSegs.length : 0) + 1) * 14
                          }px`,
                        }}
                        className="flex items-center gap-[6px] text-[var(--label-primary)] min-w-0"
                      >
                        <span className="text-[var(--label-secondary)] shrink-0">└─</span>
                        <FileArchive className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                        <span className="truncate font-semibold">
                          {isGoogleDrive
                            ? entry.zipFileName
                            : entry.zipInsideTree
                            ? entry.zipRelParts.join("\\")
                            : formatReadablePath(entry.zipFull).shortDisplay}
                        </span>
                        <span className="text-[10px] font-sans text-[var(--label-secondary)] shrink-0">
                          ({zipBadgeLabel})
                        </span>
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </>
            )
          ) : organizeBuilds && groupSegments.length > 0 ? (
            <>
              {groupSegments.map((seg, idx) => (
                <div
                  key={`grp-${idx}-${seg}`}
                  style={{ paddingLeft: `${(idx + 1) * 14}px` }}
                  className="flex items-center gap-[6px] text-[var(--profile-ink)] font-semibold min-w-0"
                >
                  <span className="text-[var(--label-secondary)] font-normal shrink-0">
                    └─
                  </span>
                  <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                  <span className="truncate">{seg}</span>
                </div>
              ))}

              {showFolderNodeInTree &&
                folderSegments.map((seg, idx) => {
                  const depth = groupSegments.length + idx + 1;
                  const isLastFolder = idx === folderSegments.length - 1;
                  return (
                    <div
                      key={`fld-${idx}-${seg}`}
                      style={{ paddingLeft: `${depth * 14}px` }}
                      className="flex items-center gap-[6px] text-[var(--label-primary)] min-w-0"
                    >
                      <span className="text-[var(--label-secondary)] shrink-0">
                        {isLastFolder && showZipNodeInTree && zipDisplay.insideTree
                          ? "├─"
                          : "└─"}
                      </span>
                      <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--label-primary)]" />
                      <span className="truncate">{seg}</span>
                      {isLastFolder && (
                        <span className="text-[10px] font-sans text-[var(--label-secondary)] shrink-0">
                          ({t("pasta da build", "build folder")})
                        </span>
                      )}
                    </div>
                  );
                })}

              {showZipNodeInTree && (
                <div
                  style={{
                    paddingLeft: `${(groupSegments.length + 1) * 14}px`,
                  }}
                  className="flex items-center gap-[6px] text-[var(--label-primary)] min-w-0"
                >
                  <span className="text-[var(--label-secondary)] shrink-0">└─</span>
                  <FileArchive className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                  <span className="truncate font-semibold">
                    {isGoogleDrive
                      ? zipDisplay.fileName
                      : zipDisplay.insideTree
                      ? zipDisplay.relParts.join("\\")
                      : formatReadablePath(zipDisplay.full).shortDisplay}
                  </span>
                  <span className="text-[10px] font-sans text-[var(--label-secondary)] shrink-0">
                    ({zipBadgeLabel})
                  </span>
                </div>
              )}
            </>
          ) : (
            <>
              {showFolderNodeInTree &&
                (folderSegments.length > 0
                  ? folderSegments
                  : [oc.folderNamePattern || "{ProjectName}"]
                ).map((seg, idx, arr) => {
                  const isLast = idx === arr.length - 1;
                  return (
                    <div
                      key={`flat-${idx}-${seg}`}
                      style={{ paddingLeft: `${(idx + 1) * 14}px` }}
                      className="flex items-center gap-[6px] text-[var(--label-primary)] min-w-0"
                    >
                      <span className="text-[var(--label-secondary)] shrink-0">
                        {isLast && showZipNodeInTree && zipDisplay.insideTree && idx === 0
                          ? "├─"
                          : "└─"}
                      </span>
                      <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                      <span className="truncate">{seg}</span>
                      {isLast && (
                        <span className="text-[10px] font-sans text-[var(--label-secondary)] shrink-0">
                          ({t("pasta da build", "build folder")})
                        </span>
                      )}
                    </div>
                  );
                })}

              {!showFolderNodeInTree &&
                extraZipParentFolders.map((seg, idx) => (
                  <div
                    key={`zsub-${idx}-${seg}`}
                    style={{ paddingLeft: `${(idx + 1) * 14}px` }}
                    className="flex items-center gap-[6px] text-[var(--profile-ink)] font-semibold min-w-0"
                  >
                    <span className="text-[var(--label-secondary)] font-normal shrink-0">
                      └─
                    </span>
                    <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                    <span className="truncate">{seg}</span>
                  </div>
                ))}

              {showZipNodeInTree && (
                <div
                  style={{
                    paddingLeft: `${(extraZipParentFolders.length + 1) * 14}px`,
                  }}
                  className="flex items-center gap-[6px] text-[var(--label-primary)] min-w-0"
                >
                  <span className="text-[var(--label-secondary)] shrink-0">└─</span>
                  <FileArchive className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                  <span className="truncate font-semibold">
                    {isGoogleDrive || extraZipParentFolders.length > 0
                      ? zipDisplay.fileName
                      : zipDisplay.insideTree
                      ? zipDisplay.relParts.join("\\")
                      : formatReadablePath(zipDisplay.full).shortDisplay}
                  </span>
                  <span className="text-[10px] font-sans text-[var(--label-secondary)] shrink-0">
                    ({zipBadgeLabel})
                  </span>
                </div>
              )}
            </>
          )}

          {isGoogleDrive && (
            <div className="mt-[4px] pt-[5px] border-t border-[var(--divider)]/70 font-sans text-[10.5px] leading-[14px] text-[var(--label-secondary)] flex items-center justify-between gap-[8px] flex-wrap">
              {usesAutoTempStaging ? (
                <span>
                  {t(
                    "Sem cópia local — a pasta temporária do PC é apagada automaticamente ao concluir.",
                    "No local copy — temporary PC files are deleted automatically on completion."
                  )}
                </span>
              ) : (
                <span className="truncate" title={readableLocalCopyRoot.fullPath}>
                  {t("Também salvo no PC:", "Also kept on PC:")}{" "}
                  <strong className="font-mono-code font-medium text-[var(--label-primary)]">
                    {readableLocalCopyRoot.shortDisplay || "…"}
                  </strong>{" "}
                  (
                  {oc.createZip
                    ? deleteFolderAfterZip
                      ? t("somente .zip", ".zip only")
                      : t("pasta + .zip", "folder + .zip")
                    : t("pasta da build", "build folder")}
                  )
                </span>
              )}
            </div>
          )}
        </div>

        {/* Clean, Self-Explanatory Pattern & Token Editor */}
        {builderOpen && (
          <div className="flex flex-col gap-[10px] pt-[8px] border-t border-[var(--divider)]">
            <div className="flex items-center justify-between gap-[10px] flex-wrap">
              <ForgeCheckbox
                checked={organizeBuilds}
                onChange={(next) => {
                  if (next) {
                    setActiveField("organizationPattern");
                    onChangeOutputConfig({
                      organizeBuilds: true,
                      organizationPattern: oc.organizationPattern?.trim()
                        ? oc.organizationPattern
                        : "{Date}-{Platform}-v{Version}-{Stage}",
                    });
                  } else {
                    setActiveField(producesZip ? "zipNamePattern" : "folderNamePattern");
                    onChangeOutputConfig({ organizeBuilds: false });
                  }
                }}
                label={t(
                  "Criar subpastas para organizar cada build",
                  "Create subfolders to organize each build"
                )}
              />

              <label className="flex items-center gap-[6px] text-[11px] font-medium text-[var(--label-secondary)]">
                {t("Canal {Channel}:", "{Channel}:")}
                <select
                  value={channel}
                  onChange={(e) => onChangeOutputConfig({ channel: e.target.value })}
                  title={t("Valor usado pela chave {Channel}", "Value used by {Channel}")}
                  className="h-[26px] px-[7px] rounded-[7px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[11px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)]"
                >
                  <option value="">{t("Nenhum (internal)", "None (internal)")}</option>
                  {channelOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {organizeBuilds && (
              <div className="flex flex-col gap-[5px]">
                <div className="flex items-center justify-between gap-[8px] flex-wrap">
                  <div className="flex items-center gap-[6px] min-w-0 flex-wrap">
                    <label className="text-[11.5px] font-semibold text-[var(--label-primary)]">
                      {t("Subpastas da build", "Build subfolders")}
                    </label>
                    {groupSegments.length > 0 && (
                      <span className="font-mono-code text-[10.5px] text-[var(--profile-ink)] truncate">
                        → {groupSegments.join("/")}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveField("organizationPattern");
                      insertAtCursor("organizationPattern", "/");
                    }}
                    className="h-[22px] px-[8px] rounded-[6px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] text-[10.5px] font-medium text-[var(--profile-ink)] flex items-center gap-[4px] cursor-pointer"
                  >
                    <FolderPlus className="w-[11px] h-[11px]" />
                    <span>{t("+ Subpasta (/)", "+ Subfolder (/)")}</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={organizationPattern}
                  onFocus={(e) => {
                    setActiveField("organizationPattern");
                    trackCursor("organizationPattern", e.currentTarget);
                  }}
                  onSelect={(e) => trackCursor("organizationPattern", e.currentTarget)}
                  onKeyUp={(e) => trackCursor("organizationPattern", e.currentTarget)}
                  onClick={(e) => trackCursor("organizationPattern", e.currentTarget)}
                  onChange={(e) => {
                    trackCursor("organizationPattern", e.currentTarget);
                    onChangeOutputConfig({ organizationPattern: e.target.value });
                  }}
                  placeholder="{Date}/{Platform}-v{Version}-{Stage}"
                  className={`h-[34px] px-[10px] rounded-[9px] border bg-[var(--fill-primary)] text-[12px] font-mono text-[var(--label-primary)] outline-none ${
                    orgIssues.some((i) => i.severity === "error")
                      ? "border-[var(--red)]"
                      : effectiveActiveField === "organizationPattern"
                      ? "border-[var(--profile-border)]"
                      : "border-[var(--divider)]"
                  }`}
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
              {producesZip && (
                <div className="flex flex-col gap-[5px]">
                  <div className="flex items-center justify-between gap-[6px] min-w-0">
                    <label className="text-[11.5px] font-semibold text-[var(--label-primary)] shrink-0">
                      {t("Nome do arquivo .zip", ".zip filename")}
                    </label>
                    {zipDisplay.fileName && (
                      <span className="font-mono-code text-[10.5px] text-[var(--profile-ink)] truncate">
                        → {zipDisplay.fileName}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={zipNamePattern}
                    onFocus={(e) => {
                      setActiveField("zipNamePattern");
                      trackCursor("zipNamePattern", e.currentTarget);
                    }}
                    onSelect={(e) => trackCursor("zipNamePattern", e.currentTarget)}
                    onKeyUp={(e) => trackCursor("zipNamePattern", e.currentTarget)}
                    onClick={(e) => trackCursor("zipNamePattern", e.currentTarget)}
                    onChange={(e) => {
                      trackCursor("zipNamePattern", e.currentTarget);
                      onChangeOutputConfig({ zipNamePattern: e.target.value });
                    }}
                    placeholder="{ProjectName}_{Platform}_v{Version}-{Stage}.zip"
                    className={`h-[34px] px-[10px] rounded-[9px] border bg-[var(--fill-primary)] text-[12px] font-mono text-[var(--label-primary)] outline-none ${
                      zipIssues.some((i) => i.severity === "error")
                        ? "border-[var(--red)]"
                        : effectiveActiveField === "zipNamePattern"
                        ? "border-[var(--profile-border)]"
                        : "border-[var(--divider)]"
                    }`}
                  />
                </div>
              )}

              <div className="flex flex-col gap-[5px]">
                <div className="flex items-center justify-between gap-[6px] min-w-0">
                  <label className="text-[11.5px] font-semibold text-[var(--label-primary)] truncate">
                    {isZipOnlyTree
                      ? t("Pasta interna (ao extrair o .zip)", "Inner folder (inside .zip)")
                      : organizeBuilds
                      ? t("Pasta da build", "Build folder")
                      : t("Pasta da build (use / para subpastas)", "Build folder (/ for subfolders)")}
                  </label>
                  <div className="flex items-center gap-[5px] shrink-0">
                    {folderSegments.length > 0 && (
                      <span className="font-mono-code text-[10.5px] text-[var(--label-secondary)] truncate max-w-[130px]">
                        → {folderSegments.join("/")}
                      </span>
                    )}
                    {!organizeBuilds && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveField("folderNamePattern");
                          insertAtCursor("folderNamePattern", "/");
                        }}
                        title={t("Inserir / para criar subpasta", "Insert / for nested subfolder")}
                        className="h-[20px] px-[6px] rounded-[5px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] text-[10px] text-[var(--profile-ink)] cursor-pointer"
                      >
                        + /
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={folderNamePattern}
                  onFocus={(e) => {
                    setActiveField("folderNamePattern");
                    trackCursor("folderNamePattern", e.currentTarget);
                  }}
                  onSelect={(e) => trackCursor("folderNamePattern", e.currentTarget)}
                  onKeyUp={(e) => trackCursor("folderNamePattern", e.currentTarget)}
                  onClick={(e) => trackCursor("folderNamePattern", e.currentTarget)}
                  onChange={(e) => {
                    trackCursor("folderNamePattern", e.currentTarget);
                    onChangeOutputConfig({ folderNamePattern: e.target.value });
                  }}
                  placeholder="{ProjectName}"
                  className={`h-[34px] px-[10px] rounded-[9px] border bg-[var(--fill-primary)] text-[12px] font-mono text-[var(--label-primary)] outline-none ${
                    folderIssues.some((i) => i.severity === "error")
                      ? "border-[var(--red)]"
                      : effectiveActiveField === "folderNamePattern"
                      ? "border-[var(--profile-border)]"
                      : "border-[var(--divider)]"
                  }`}
                />
              </div>
            </div>

            {/* Instant Validation Alerts */}
            {activeFieldIssues.map((iss, idx) => (
              <IssueAlertBanner key={`active-${idx}`} issue={iss} />
            ))}
            {effectiveActiveField !== "organizationPattern" &&
              orgIssues.map((iss, idx) => (
                <IssueAlertBanner key={`org-other-${idx}`} issue={iss} />
              ))}
            {effectiveActiveField !== "folderNamePattern" &&
              folderIssues.map((iss, idx) => (
                <IssueAlertBanner key={`fld-other-${idx}`} issue={iss} />
              ))}
            {effectiveActiveField !== "zipNamePattern" &&
              zipIssues.map((iss, idx) => (
                <IssueAlertBanner key={`zip-other-${idx}`} issue={iss} />
              ))}

            {/* Date & Platform Format Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
              <div className="flex flex-col gap-[4px]">
                <span className="text-[11px] font-medium text-[var(--label-secondary)]">
                  {t("Formato de {Date}", "{Date} format")}
                </span>
                <select
                  value={dateFormat}
                  onChange={(e) =>
                    onChangeOutputConfig({
                      dateFormat: e.target.value as OutputDateFormat,
                    })
                  }
                  className="h-[30px] px-[9px] rounded-[8px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[11.5px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)]"
                >
                  <option value="dd_mm_yyyy">09-12-2026 (DD-MM-AAAA)</option>
                  <option value="yyyy_mm_dd">2026-12-09 (AAAA-MM-DD)</option>
                  <option value="dd_mm_yyyy_compact">09122026</option>
                  <option value="yyyy_mm_dd_compact">20261209</option>
                </select>
              </div>

              <div className="flex flex-col gap-[4px]">
                <span className="text-[11px] font-medium text-[var(--label-secondary)]">
                  {t("Formato de {Platform}", "{Platform} format")}
                </span>
                <select
                  value={platformFormat}
                  onChange={(e) =>
                    onChangeOutputConfig({
                      platformFormat: e.target.value as OutputPlatformFormat,
                    })
                  }
                  className="h-[30px] px-[9px] rounded-[8px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[11.5px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)]"
                >
                  <option value="unreal">Win64 / Linux / Mac</option>
                  <option value="friendly">PC / Linux / Mac</option>
                  <option value="os_name">Windows / Linux / macOS</option>
                </select>
              </div>
            </div>

            {/* Compact Click-to-Insert Token Chips */}
            <div className="flex flex-col gap-[6px]">
              <div className="flex items-center justify-between gap-[8px] flex-wrap">
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--label-secondary)]">
                  {t("Chaves {} disponíveis (clique para inserir)", "Available {} keys (click to insert)")}
                </span>
                <span className="text-[10.5px] text-[var(--profile-ink)] font-medium">
                  {t("Inserindo em:", "Inserting into:")}{" "}
                  {effectiveActiveField === "organizationPattern"
                    ? t("Subpastas da build", "Build subfolders")
                    : effectiveActiveField === "zipNamePattern"
                    ? t("Nome do .zip", ".zip filename")
                    : isZipOnlyTree
                    ? t("Pasta interna do .zip", "Inner .zip folder")
                    : t("Pasta da build", "Build folder")}
                </span>
              </div>

              <div className="flex flex-wrap gap-[5px]">
                {visibleTokens.map((item) => (
                  <button
                    key={item.token}
                    type="button"
                    onClick={() => insertAtCursor(effectiveActiveField, item.token)}
                    title={
                      lang === "en"
                        ? `${item.descEn} (e.g. ${item.sample})`
                        : `${item.descPt} (ex: ${item.sample})`
                    }
                    className="rounded-[7px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] hover:border-[var(--profile-border)] px-[7px] py-[4px] cursor-pointer transition-colors inline-flex items-center gap-[5px]"
                  >
                    <span className="font-mono-code text-[11px] font-semibold text-[var(--profile-ink)]">
                      {item.token}
                    </span>
                    <span className="text-[10px] text-[var(--label-secondary)]">
                      {item.sample}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const IssueAlertBanner: React.FC<{ issue: PatternValidationIssue }> = ({
  issue,
}) => {
  const { lang } = useI18n();
  const isError = issue.severity === "error";
  return (
    <div
      className={`rounded-[8px] border px-[10px] py-[7px] flex items-start gap-[8px] text-[11.5px] leading-[15px] ${
        isError
          ? "bg-[var(--tint-red)] border-[var(--red)]/35 text-[var(--red)]"
          : "bg-[var(--tint-yellow)] border-[var(--yellow)]/35 text-[var(--yellow)]"
      }`}
    >
      {isError ? (
        <XCircle className="w-[14px] h-[14px] shrink-0 mt-[1px]" />
      ) : (
        <AlertTriangle className="w-[14px] h-[14px] shrink-0 mt-[1px]" />
      )}
      <span>{lang === "en" ? issue.messageEn : issue.messagePt}</span>
    </div>
  );
};
