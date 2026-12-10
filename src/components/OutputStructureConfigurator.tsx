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
  LayoutTemplate,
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

type PatternFieldKey = "organizationPattern" | "folderNamePattern" | "zipNamePattern";

export interface OutputStructureConfiguratorProps {
  profile: BuildProfile;
  settings?: GlobalSettings | null;
  previewRootDir: string;
  previewGroupDir: string | null;
  previewOutDir: string;
  previewZipPath: string;
  onChangeOutputConfig: (partial: Partial<BuildProfile["outputConfig"]>) => void;
  onPickOutputRoot: () => void;
  /** Compact mode collapses the full token shelf behind an inline toggle pill until clicked. */
  defaultExpanded?: boolean;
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
  onChangeOutputConfig,
  onPickOutputRoot,
  defaultExpanded = false,
  showZipCheckbox = true,
  onShowToast,
}) => {
  const { t, lang } = useI18n();
  const oc = profile.outputConfig;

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
    organizeBuilds ? "organizationPattern" : "folderNamePattern"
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
    const configured = settings?.outputChannels?.length ? settings.outputChannels : DEFAULT_OUTPUT_CHANNELS;
    return channel && !configured.includes(channel) ? [...configured, channel] : configured;
  }, [settings?.outputChannels, channel]);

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
    setActiveField(preset.organizeBuilds ? "organizationPattern" : "folderNamePattern");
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

  const effectiveRootRaw =
    oc.outputRootDir.trim() ||
    previewRootDir.trim() ||
    settings?.defaultBuildsRoot ||
    "";
  const readableRoot = useMemo(
    () => formatReadablePath(effectiveRootRaw),
    [effectiveRootRaw]
  );

  const effectiveActiveField: PatternFieldKey =
    activeField === "organizationPattern" && !organizeBuilds
      ? "folderNamePattern"
      : activeField === "zipNamePattern" && !oc.createZip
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

  // Validation across root & pattern fields
  const rootIssues = useMemo(
    () => validateRootDirectoryInput(oc.outputRootDir),
    [oc.outputRootDir]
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
    () => (oc.createZip ? validateOutputPattern(zipNamePattern, "zip") : []),
    [oc.createZip, zipNamePattern]
  );

  const activeFieldIssues: PatternValidationIssue[] = useMemo(() => {
    if (effectiveActiveField === "organizationPattern") return orgIssues;
    if (effectiveActiveField === "zipNamePattern") return zipIssues;
    return folderIssues;
  }, [effectiveActiveField, orgIssues, folderIssues, zipIssues]);

  const anyIssueCount =
    rootIssues.length + orgIssues.length + folderIssues.length + zipIssues.length;

  // Nested subfolder segments separated cleanly from huge root path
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
    if (!oc.createZip || !previewZipPath) return { insideTree: false, relParts: [] as string[], full: "" };
    const base =
      organizeBuilds && previewGroupDir ? previewGroupDir : resolvedRootForTree;
    const rel = extractRelativeSegments(previewZipPath, base);
    const inside =
      Boolean(base) &&
      previewZipPath.toLowerCase().startsWith(base.replace(/[\\/]+$/, "").toLowerCase());
    return { insideTree: inside, relParts: rel, full: previewZipPath };
  }, [oc.createZip, previewZipPath, organizeBuilds, previewGroupDir, resolvedRootForTree]);

  const orgPresets = useMemo(
    () => [
      {
        label: t("Data / Plataforma-Versão", "Date / Platform-Version"),
        pattern: "{Date}/{Platform}-v{Version}-{Stage}",
      },
      {
        label: t("Plataforma / Config / vVersão", "Platform / Config / vVersion"),
        pattern: "{Platform}/{Config}/v{Version}-{Stage}",
      },
      {
        label: t("Data-Plataforma-Versão", "Date-Platform-Version"),
        pattern: "{Date}-{Platform}-v{Version}-{Stage}",
      },
      {
        label: t("Branch / Build #", "Branch / Build #"),
        pattern: "{Branch}/b{Build}-v{Version}-{Stage}",
      },
    ],
    [t]
  );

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

  return (
    <div className="flex flex-col gap-[10px]">
      {/* 1. Smart Output Root Display (Handles giant Google Drive shortcut paths cleanly) */}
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
                  ? `${readableRoot.fullPath}\n\n(${t("Clique para editar o caminho", "Click to edit path")})`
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

        {rootIssues.map((iss, idx) => (
          <IssueAlertBanner key={`root-${idx}`} issue={iss} />
        ))}
      </div>

      {/* 2. Subfolder & Pattern Controls Header */}
      <div className="rounded-[11px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[12px] flex flex-col gap-[10px]">
        <div className="flex items-center justify-between gap-[10px] flex-wrap">
          <div className="flex items-center gap-[8px] min-w-0">
            <FolderTree className="w-[14px] h-[14px] text-[var(--profile-ink)] shrink-0" />
            <span className="text-[12px] font-semibold text-[var(--label-primary)]">
              {t("Estrutura de pastas, subpastas e nomes", "Subfolders & naming structure")}
            </span>
            {anyIssueCount > 0 && (
              <span className="px-[6px] py-[1px] rounded-full bg-[var(--tint-red)] border border-[var(--red)]/30 text-[10px] font-semibold text-[var(--red)]">
                {anyIssueCount}{" "}
                {anyIssueCount === 1
                  ? t("aviso", "warning")
                  : t("avisos", "warnings")}
              </span>
            )}
          </div>

          <div className="flex items-center gap-[6px]">
            <button
              type="button"
              onClick={() => {
                const next = !organizeBuilds;
                if (next) {
                  setActiveField("organizationPattern");
                  onChangeOutputConfig({
                    organizeBuilds: true,
                    organizationPattern: oc.organizationPattern?.trim()
                      ? oc.organizationPattern
                      : "{Date}-{Platform}-v{Version}-{Stage}",
                  });
                } else {
                  setActiveField("folderNamePattern");
                  onChangeOutputConfig({ organizeBuilds: false });
                }
              }}
              className={`h-[26px] px-[9px] rounded-[7px] border text-[11px] font-medium cursor-pointer transition-colors ${
                organizeBuilds
                  ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                  : "border-[var(--divider)] bg-[var(--fill-primary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
              }`}
            >
              {organizeBuilds
                ? t("Subpasta por build: Ativa", "Build subfolder: On")
                : t("Pasta direta (sem grupo)", "Direct flat folder")}
            </button>

            {!defaultExpanded && (
              <button
                type="button"
                onClick={() => setBuilderOpen((v) => !v)}
                className={`h-[26px] px-[9px] rounded-[7px] border text-[11px] font-medium flex items-center gap-[5px] cursor-pointer transition-colors ${
                  builderOpen
                    ? "border-[var(--profile-border)] bg-[var(--fill-primary)] text-[var(--label-primary)]"
                    : "border-[var(--divider)] bg-[var(--fill-primary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                }`}
              >
                <SlidersHorizontal className="w-[11px] h-[11px]" />
                <span>
                  {builderOpen
                    ? t("Ocultar editor", "Hide editor")
                    : t("Editar pastas e chaves {}", "Edit folders & {} tokens")}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-[8px] flex-wrap">
          <label className="flex items-center gap-[6px] text-[11px] font-medium text-[var(--label-secondary)]">
            {t("Canal", "Channel")}
            <select
              value={channel}
              onChange={(e) => onChangeOutputConfig({ channel: e.target.value })}
              title={t("Usado pela chave {Channel}", "Used by the {Channel} key")}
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
          {layoutPresets.length > 0 && (
            <div className="flex items-center gap-[5px] flex-wrap">
              <LayoutTemplate className="w-[12px] h-[12px] text-[var(--label-secondary)]" />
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
        </div>

        {storageTargets.length > 0 && (
          <div className="flex items-center gap-[5px] flex-wrap">
            <span className="text-[11px] font-medium text-[var(--label-secondary)] mr-[3px]">
              {t("Copiar também para", "Also copy to")}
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

        {/* Live Subfolder Tree Preview (ALWAYS clean and never hidden behind giant Drive path) */}
        <div className="rounded-[9px] border border-[var(--divider)] bg-[var(--fill-primary)]/70 px-[12px] py-[10px] flex flex-col gap-[4px] font-mono-code text-[11.5px] leading-[17px]">
          <div
            className="flex items-center gap-[6px] text-[var(--label-secondary)] min-w-0"
            title={readableRoot.fullPath}
          >
            <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--label-secondary)]" />
            <span className="truncate font-semibold text-[var(--label-primary)]">
              {readableRoot.shortDisplay || "…"}
            </span>
          </div>

          {organizeBuilds && groupSegments.length > 0 ? (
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
              {folderSegments.map((seg, idx) => {
                const depth = groupSegments.length + idx + 1;
                const isLastFolder = idx === folderSegments.length - 1;
                return (
                  <div
                    key={`fld-${idx}-${seg}`}
                    style={{ paddingLeft: `${depth * 14}px` }}
                    className="flex items-center gap-[6px] text-[var(--label-primary)] min-w-0"
                  >
                    <span className="text-[var(--label-secondary)] shrink-0">
                      {isLastFolder && zipDisplay.insideTree ? "├─" : "└─"}
                    </span>
                    <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--label-primary)]" />
                    <span className="truncate">{seg}</span>
                    {isLastFolder && (
                      <span className="text-[10px] font-sans text-[var(--label-secondary)] shrink-0">
                        ({t("build", "build")})
                      </span>
                    )}
                  </div>
                );
              })}
              {oc.createZip && zipDisplay.full && (
                <div
                  style={{
                    paddingLeft: `${(groupSegments.length + 1) * 14}px`,
                  }}
                  className="flex items-center gap-[6px] text-[var(--label-primary)] min-w-0"
                >
                  <span className="text-[var(--label-secondary)] shrink-0">└─</span>
                  <FileArchive className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                  <span className="truncate">
                    {zipDisplay.insideTree
                      ? zipDisplay.relParts.join("\\")
                      : formatReadablePath(zipDisplay.full).shortDisplay}
                  </span>
                </div>
              )}
            </>
          ) : (
            <>
              {(folderSegments.length > 0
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
                      {isLast && zipDisplay.insideTree && idx === 0 ? "├─" : "└─"}
                    </span>
                    <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                    <span className="truncate">{seg}</span>
                  </div>
                );
              })}
              {oc.createZip && zipDisplay.full && (
                <div
                  style={{ paddingLeft: `14px` }}
                  className="flex items-center gap-[6px] text-[var(--label-primary)] min-w-0"
                >
                  <span className="text-[var(--label-secondary)] shrink-0">└─</span>
                  <FileArchive className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                  <span className="truncate">
                    {zipDisplay.insideTree
                      ? zipDisplay.relParts.join("\\")
                      : formatReadablePath(zipDisplay.full).shortDisplay}
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Full Expanded Pattern, Subfolder & Token Studio */}
        {builderOpen && (
          <div className="flex flex-col gap-[10px] pt-[4px] border-t border-[var(--divider)]">
            {organizeBuilds && (
              <>
                <div className="flex flex-col gap-[5px]">
                  <div className="flex items-center justify-between gap-[8px]">
                    <label className="text-[11.5px] font-medium text-[var(--label-secondary)]">
                      {t(
                        "Subpasta(s) da Build — use / para criar subpastas",
                        "Build subfolder(s) — use / to create nested subfolders"
                      )}
                    </label>
                    <button
                      type="button"
                      onClick={() => insertAtCursor("organizationPattern", "/")}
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
                    placeholder="{Date}/{Platform}-v{Version}"
                    className={`h-[34px] px-[10px] rounded-[9px] border bg-[var(--fill-primary)] text-[12px] font-mono text-[var(--label-primary)] outline-none ${
                      orgIssues.some((i) => i.severity === "error")
                        ? "border-[var(--red)]"
                        : activeField === "organizationPattern"
                        ? "border-[var(--profile-border)]"
                        : "border-[var(--divider)]"
                    }`}
                  />
                </div>

                <div className="flex flex-wrap gap-[5px]">
                  {orgPresets.map((p) => {
                    const active = organizationPattern === p.pattern;
                    return (
                      <button
                        key={p.pattern}
                        type="button"
                        onClick={() => {
                          setActiveField("organizationPattern");
                          onChangeOutputConfig({ organizationPattern: p.pattern });
                        }}
                        className={`rounded-[7px] border px-[8px] py-[3px] text-[10.5px] cursor-pointer transition-colors ${
                          active
                            ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                            : "border-[var(--divider)] bg-[var(--fill-primary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
              <div className="flex flex-col gap-[5px]">
                <div className="flex items-center justify-between gap-[6px]">
                  <label className="text-[11.5px] font-medium text-[var(--label-secondary)]">
                    {organizeBuilds
                      ? t("Pasta final do projeto", "Project folder inside build")
                      : t("Pasta da Build (com subpastas /)", "Build folder (use / for subfolders)")}
                  </label>
                  <button
                    type="button"
                    onClick={() => insertAtCursor("folderNamePattern", "/")}
                    title={t("Inserir / para criar subpasta", "Insert / for nested subfolder")}
                    className="h-[20px] px-[6px] rounded-[5px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] text-[10px] text-[var(--profile-ink)] cursor-pointer"
                  >
                    + /
                  </button>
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

              {oc.createZip && (
                <div className="flex flex-col gap-[5px]">
                  <label className="text-[11.5px] font-medium text-[var(--label-secondary)]">
                    {t("Nome do arquivo .zip", ".zip filename pattern")}
                  </label>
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
                    placeholder="{ProjectName}_{Platform}_v{Version}"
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
            </div>

            {/* Instant Validation Alerts for Blocked Characters / Unknown Tokens */}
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
                  className="h-[32px] px-[9px] rounded-[8px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[11.5px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)]"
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
                  className="h-[32px] px-[9px] rounded-[8px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[11.5px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)]"
                >
                  <option value="unreal">Win64 / Linux / Mac</option>
                  <option value="friendly">PC / Linux / Mac</option>
                  <option value="os_name">Windows / Linux / macOS</option>
                </select>
              </div>
            </div>

            {/* All Available Token Keys + Explanations */}
            <div className="flex flex-col gap-[7px]">
              <div className="flex items-center justify-between gap-[8px] flex-wrap">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--label-secondary)]">
                  {t(
                    "Todas as chaves {} disponíveis (clique para inserir)",
                    "All available {} keys (click to insert)"
                  )}
                </span>
                <span className="text-[10.5px] text-[var(--profile-ink)] font-medium">
                  {t("Inserindo em:", "Inserting into:")}{" "}
                  {effectiveActiveField === "organizationPattern"
                    ? t("Subpasta(s) da Build", "Build Subfolder(s)")
                    : effectiveActiveField === "zipNamePattern"
                    ? t("Nome do .zip", ".zip Name")
                    : t("Pasta final", "Project Folder")}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-[6px]">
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
                    className="rounded-[8px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] hover:border-[var(--profile-border)] px-[8px] py-[6px] text-left cursor-pointer transition-colors flex flex-col gap-[1px] min-w-0"
                  >
                    <span className="font-mono-code text-[11px] font-semibold text-[var(--profile-ink)] truncate">
                      {item.token}
                    </span>
                    <span className="text-[10px] leading-[13px] text-[var(--label-secondary)] truncate">
                      {lang === "en" ? item.descEn : item.descPt}
                    </span>
                  </button>
                ))}
              </div>

              <p className="text-[10.5px] leading-[14px] text-[var(--label-secondary)] m-0">
                {t(
                  `Você também pode digitar separadores e textos livres (-, _, ., [ ], espaços) e usar / para criar subpastas. Caracteres proibidos no Windows (< > : " | ? *) mostram alerta imediato.`,
                  `You can freely type custom separators (-, _, ., [ ], spaces) and use / for subfolders. Windows-blocked characters (< > : " | ? *) trigger an instant warning.`
                )}
              </p>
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
