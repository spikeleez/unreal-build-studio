import React, { useMemo, useRef, useState } from "react";
import { FileArchive, Folder, FolderTree } from "lucide-react";
import { useI18n } from "../i18n";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import type {
  ArtifactCleanupResult,
  BuildHistoryEntry,
  BuildProfile,
  DiskVolumeInfo,
  OutputDateFormat,
  OutputPlatformFormat,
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

const FOLDER_TOKENS = [
  "{Date}",
  "{Platform}",
  "{Config}",
  "{Version}",
  "{Build}",
  "{ProjectName}",
  "{Branch}",
  "{ShortCommit}",
  "{Variant}",
  "{Day}",
  "{Month}",
  "{Year}",
  "{Time}",
] as const;

const ZIP_TOKENS = [
  "{FolderName}",
  "{GroupName}",
  "{ProjectName}",
  "{Version}",
  "{Build}",
  "{Date}",
  "{Platform}",
  "{Config}",
  "{Variant}",
] as const;

function stripPrefixPath(fullPath: string, basePath: string): string {
  const full = fullPath.trim();
  const base = basePath.trim().replace(/[\\/]+$/, "");
  if (!full || !base) return full;
  if (
    full.toLowerCase().startsWith(base.toLowerCase()) &&
    (full[base.length] === "\\" || full[base.length] === "/")
  ) {
    return full.slice(base.length + 1);
  }
  return full;
}

export const OutputDiskView: React.FC<{
  profile: BuildProfile;
  previewRootDir: string;
  previewGroupDir: string | null;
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
  previewRootDir,
  previewGroupDir,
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
  const { t, lang } = useI18n();
  const oc = profile.outputConfig;
  const uc = profile.unrealConfig;

  const organizeBuilds = Boolean(oc.organizeBuilds);
  const organizationPattern =
    oc.organizationPattern ?? "{Date}-{Platform}-v{Version}";
  const dateFormat: OutputDateFormat = oc.dateFormat ?? "dd_mm_yyyy";
  const platformFormat: OutputPlatformFormat = oc.platformFormat ?? "unreal";

  const [activePatternTarget, setActivePatternTarget] = useState<
    "organizationPattern" | "folderNamePattern"
  >(organizeBuilds ? "organizationPattern" : "folderNamePattern");
  const cursorPosRef = useRef<
    Partial<
      Record<
        "organizationPattern" | "folderNamePattern" | "zipNamePattern",
        { start: number; end: number }
      >
    >
  >({});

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

  const trackCursor = (
    field: "organizationPattern" | "folderNamePattern" | "zipNamePattern",
    el: HTMLInputElement
  ) => {
    cursorPosRef.current[field] = {
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
    };
  };

  const insertTokenInto = (
    field: "organizationPattern" | "folderNamePattern" | "zipNamePattern",
    currentVal: string,
    token: string
  ) => {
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

  const effectiveTarget = organizeBuilds
    ? activePatternTarget
    : "folderNamePattern";

  const effectiveRoot = previewRootDir || oc.outputRootDir || "—";
  const groupBase = previewGroupDir || effectiveRoot;
  const relGroupName = previewGroupDir
    ? stripPrefixPath(previewGroupDir, effectiveRoot)
    : "";
  const relFolderName = previewOutDir
    ? stripPrefixPath(previewOutDir, groupBase)
    : "—";
  const zipInsideGroup =
    Boolean(previewZipPath) &&
    stripPrefixPath(previewZipPath, groupBase) !== previewZipPath;
  const relZipName = previewZipPath
    ? stripPrefixPath(previewZipPath, groupBase)
    : "";

  const orgPresets = useMemo(
    () => [
      {
        label: t("Data-Plataforma-Versão", "Date-Platform-Version"),
        pattern: "{Date}-{Platform}-v{Version}",
      },
      {
        label: t("Data-Plataforma-Config-Versão", "Date-Platform-Config-Version"),
        pattern: "{Date}-{Platform}-{Config}-v{Version}",
      },
      {
        label: t("Data-Plataforma-Versão-Build", "Date-Platform-Version-Build"),
        pattern: "{Date}-{Platform}-v{Version}-b{Build}",
      },
      {
        label: t("Subpastas Data/Plataforma", "Subfolders Date/Platform"),
        pattern: "{Date}/{Platform}-v{Version}",
      },
    ],
    [t]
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
        title={t(
          "Espaço para a próxima entrega.",
          "Room for your next release."
        )}
        subtitle={t(
          "Defina onde salvar, o que preservar e quando compactar.",
          "Configure output paths, retention policy, and optional ZIP packaging."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
          {/* Card 1 */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Onde sua build vai morar", "Where your build will live")}
            </h2>

            <ForgeFieldLabel label={t("Pasta de saída", "Output directory")}>
              <ForgeTextField
                value={oc.outputRootDir}
                onChange={(e) => patchOc({ outputRootDir: e.target.value })}
                placeholder={t("D:\\Builds\\MeuJogo", "D:\\Builds\\MyGame")}
                actionLabel={t("Procurar…", "Browse…")}
                onAction={onPickOutputRoot}
              />
            </ForgeFieldLabel>

            {/* Auto-organization toggle */}
            <div className="flex items-center justify-between gap-[12px] rounded-[10px] bg-[var(--fill-tertiary)] border border-[var(--divider)] px-[14px] py-[11px]">
              <div className="flex flex-col gap-[2px] min-w-0">
                <span className="text-[12px] leading-[16px] font-semibold text-[var(--label-primary)]">
                  {t(
                    "Organização automática em pastas",
                    "Automatic folder organization"
                  )}
                </span>
                <span className="text-[11px] leading-[14px] text-[var(--label-secondary)]">
                  {t(
                    "Cria uma pasta por build agrupando a pasta do projeto e o arquivo .zip.",
                    "Groups the project build folder and .zip inside a dedicated release folder."
                  )}
                </span>
              </div>
              <ForgeSwitch
                checked={organizeBuilds}
                onChange={(v) => {
                  if (v) {
                    setActivePatternTarget("organizationPattern");
                    patchOc({
                      organizeBuilds: true,
                      organizationPattern: oc.organizationPattern?.trim()
                        ? oc.organizationPattern
                        : "{Date}-{Platform}-v{Version}",
                    });
                  } else {
                    setActivePatternTarget("folderNamePattern");
                    patchOc({ organizeBuilds: false });
                  }
                }}
              />
            </div>

            {organizeBuilds ? (
              <>
                <ForgeFieldLabel
                  label={t(
                    "Pasta organizadora (padrão com chaves {})",
                    "Organization folder pattern ({} tokens)"
                  )}
                >
                  <ForgeTextField
                    value={organizationPattern}
                    onFocus={(e) => {
                      setActivePatternTarget("organizationPattern");
                      trackCursor("organizationPattern", e.currentTarget);
                    }}
                    onSelect={(e) =>
                      trackCursor("organizationPattern", e.currentTarget)
                    }
                    onKeyUp={(e) =>
                      trackCursor("organizationPattern", e.currentTarget)
                    }
                    onClick={(e) =>
                      trackCursor("organizationPattern", e.currentTarget)
                    }
                    onChange={(e) => {
                      trackCursor("organizationPattern", e.currentTarget);
                      patchOc({ organizationPattern: e.target.value });
                    }}
                    placeholder="{Date}-{Platform}-v{Version}"
                  />
                </ForgeFieldLabel>

                <div className="flex flex-wrap gap-[6px]">
                  {orgPresets.map((preset) => {
                    const isActive = organizationPattern === preset.pattern;
                    return (
                      <button
                        key={preset.pattern}
                        type="button"
                        onClick={() => {
                          setActivePatternTarget("organizationPattern");
                          patchOc({ organizationPattern: preset.pattern });
                        }}
                        className={`rounded-[8px] border px-[9px] py-[4px] text-[11px] leading-[14px] cursor-pointer transition-colors ${
                          isActive
                            ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                            : "bg-[var(--fill-tertiary)] border-[var(--divider)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <ForgeFieldLabel
                  label={t(
                    "Pasta do projeto (dentro da build)",
                    "Project folder (inside build)"
                  )}
                >
                  <ForgeTextField
                    value={oc.folderNamePattern}
                    onFocus={(e) => {
                      setActivePatternTarget("folderNamePattern");
                      trackCursor("folderNamePattern", e.currentTarget);
                    }}
                    onSelect={(e) =>
                      trackCursor("folderNamePattern", e.currentTarget)
                    }
                    onKeyUp={(e) =>
                      trackCursor("folderNamePattern", e.currentTarget)
                    }
                    onClick={(e) =>
                      trackCursor("folderNamePattern", e.currentTarget)
                    }
                    onChange={(e) => {
                      trackCursor("folderNamePattern", e.currentTarget);
                      patchOc({ folderNamePattern: e.target.value });
                    }}
                    placeholder="{ProjectName}"
                    actionLabel={
                      oc.folderNamePattern.trim() !== "{ProjectName}"
                        ? t("Usar {ProjectName}", "Use {ProjectName}")
                        : undefined
                    }
                    onAction={() => patchOc({ folderNamePattern: "{ProjectName}" })}
                  />
                </ForgeFieldLabel>
              </>
            ) : (
              <ForgeFieldLabel label={t("Nome da pasta (padrão)", "Folder pattern")}>
                <ForgeTextField
                  value={oc.folderNamePattern}
                  onFocus={(e) => {
                    setActivePatternTarget("folderNamePattern");
                    trackCursor("folderNamePattern", e.currentTarget);
                  }}
                  onSelect={(e) =>
                    trackCursor("folderNamePattern", e.currentTarget)
                  }
                  onKeyUp={(e) =>
                    trackCursor("folderNamePattern", e.currentTarget)
                  }
                  onClick={(e) =>
                    trackCursor("folderNamePattern", e.currentTarget)
                  }
                  onChange={(e) => {
                    trackCursor("folderNamePattern", e.currentTarget);
                    patchOc({ folderNamePattern: e.target.value });
                  }}
                  placeholder="{ProjectName}_{Config}_v{Version}"
                  actionLabel={
                    oc.folderNamePattern.trim() === "{ProjectName}"
                      ? t("Padrão completo", "Full pattern")
                      : undefined
                  }
                  onAction={() =>
                    patchOc({
                      folderNamePattern: "{ProjectName}_{Config}_v{Version}",
                    })
                  }
                />
              </ForgeFieldLabel>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
              <ForgeFieldLabel label={t("Formato de {Date}", "{Date} format")}>
                <ForgeSelect
                  value={dateFormat}
                  onChange={(e) =>
                    patchOc({ dateFormat: e.target.value as OutputDateFormat })
                  }
                >
                  <option value="dd_mm_yyyy">
                    {t("Dia-Mês-Ano (07-12-2026)", "Day-Month-Year (07-12-2026)")}
                  </option>
                  <option value="yyyy_mm_dd">
                    {t("Ano-Mês-Dia (2026-12-07)", "Year-Month-Day (2026-12-07)")}
                  </option>
                  <option value="dd_mm_yyyy_compact">
                    {t("D/M/A compacto (07122026)", "DMY compact (07122026)")}
                  </option>
                  <option value="yyyy_mm_dd_compact">
                    {t("A/M/D compacto (20261207)", "YMD compact (20261207)")}
                  </option>
                </ForgeSelect>
              </ForgeFieldLabel>

              <ForgeFieldLabel label={t("Formato de {Platform}", "{Platform} format")}>
                <ForgeSelect
                  value={platformFormat}
                  onChange={(e) =>
                    patchOc({
                      platformFormat: e.target.value as OutputPlatformFormat,
                    })
                  }
                >
                  <option value="unreal">
                    {t(
                      "Código Unreal (Win64, Linux, Mac)",
                      "Unreal code (Win64, Linux, Mac)"
                    )}
                  </option>
                  <option value="friendly">
                    {t(
                      "Amigável (PC, Linux, Mac)",
                      "Friendly (PC, Linux, Mac)"
                    )}
                  </option>
                  <option value="os_name">
                    {t(
                      "Sistema (Windows, Linux, macOS)",
                      "OS name (Windows, Linux, macOS)"
                    )}
                  </option>
                </ForgeSelect>
              </ForgeFieldLabel>
            </div>

            <div className="flex flex-col gap-[8px]">
              <div className="flex flex-wrap items-center justify-between gap-[8px]">
                <span className="text-[12px] leading-[15px] font-semibold text-[var(--label-secondary)]">
                  {t("Tokens disponíveis", "Available tokens")}
                </span>
                {organizeBuilds && (
                  <div className="flex items-center gap-[4px]">
                    <button
                      type="button"
                      onClick={() => setActivePatternTarget("organizationPattern")}
                      className={`rounded-[6px] px-[7px] py-[2px] text-[10px] leading-[13px] cursor-pointer transition-colors ${
                        effectiveTarget === "organizationPattern"
                          ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                          : "bg-[var(--fill-tertiary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                      }`}
                    >
                      {t("→ Pasta organizadora", "→ Organization folder")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePatternTarget("folderNamePattern")}
                      className={`rounded-[6px] px-[7px] py-[2px] text-[10px] leading-[13px] cursor-pointer transition-colors ${
                        effectiveTarget === "folderNamePattern"
                          ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                          : "bg-[var(--fill-tertiary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                      }`}
                    >
                      {t("→ Pasta do projeto", "→ Project folder")}
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-[6px]">
                {FOLDER_TOKENS.map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() =>
                      insertTokenInto(
                        effectiveTarget,
                        effectiveTarget === "organizationPattern"
                          ? organizationPattern
                          : oc.folderNamePattern,
                        tok
                      )
                    }
                    className="rounded-[8px] bg-[var(--fill-tertiary)] border border-[var(--divider)] px-[9px] py-[4px] font-mono-code text-[11px] leading-[14px] text-[var(--label-secondary)] hover:text-[var(--profile-ink)] cursor-pointer transition-colors"
                  >
                    {tok}
                  </button>
                ))}
              </div>
              <p className="text-[11px] leading-[14px] text-[var(--label-secondary)] m-0">
                {t(
                  "Dica: use / entre tokens para criar subpastas aninhadas (ex: {Date}/{Platform}-v{Version}).",
                  "Tip: use / between tokens to create nested subfolders (e.g. {Date}/{Platform}-v{Version})."
                )}
              </p>
            </div>

            {/* Live Folder Tree Preview */}
            <div className="flex flex-col gap-[8px] rounded-[10px] bg-[var(--fill-tertiary)] border border-[var(--divider)] p-[12px]">
              <div className="flex items-center justify-between gap-[8px]">
                <span className="inline-flex items-center gap-[6px] text-[11px] leading-[14px] font-semibold text-[var(--label-secondary)] uppercase tracking-[0.03em]">
                  <FolderTree className="w-[13px] h-[13px] text-[var(--profile-ink)]" />
                  {t("Prévia da estrutura salva", "Saved layout preview")}
                </span>
                <span className="text-[10px] leading-[13px] text-[var(--label-secondary)]">
                  {organizeBuilds
                    ? t("Modo organizado", "Organized mode")
                    : t("Modo direto", "Flat mode")}
                </span>
              </div>

              <div className="flex flex-col gap-[4px] font-mono-code text-[11px] leading-[16px]">
                <div className="flex items-center gap-[6px] text-[var(--label-secondary)] truncate">
                  <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--label-secondary)]" />
                  <span className="truncate">{effectiveRoot}</span>
                </div>

                {organizeBuilds && relGroupName ? (
                  <>
                    <div className="flex items-center gap-[6px] pl-[14px] text-[var(--profile-ink)] font-semibold truncate">
                      <span className="text-[var(--label-secondary)] font-normal">└─</span>
                      <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                      <span className="truncate">{relGroupName}</span>
                    </div>
                    <div className="flex items-center gap-[6px] pl-[34px] text-[var(--label-primary)] truncate">
                      <span className="text-[var(--label-secondary)]">
                        {oc.createZip && zipInsideGroup ? "├─" : "└─"}
                      </span>
                      <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--label-primary)]" />
                      <span className="truncate">{relFolderName}</span>
                      <span className="text-[10px] font-sans text-[var(--label-secondary)] shrink-0">
                        ({t("pasta do projeto", "project folder")})
                      </span>
                    </div>
                    {oc.createZip ? (
                      zipInsideGroup ? (
                        <div className="flex items-center gap-[6px] pl-[34px] text-[var(--label-primary)] truncate">
                          <span className="text-[var(--label-secondary)]">└─</span>
                          <FileArchive className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                          <span className="truncate">{relZipName}</span>
                          <span className="text-[10px] font-sans text-[var(--label-secondary)] shrink-0">
                            ({t("projeto zippado", "zipped project")})
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-[6px] pl-[34px] text-[var(--label-secondary)] truncate">
                          <span>└─</span>
                          <FileArchive className="w-[13px] h-[13px] shrink-0" />
                          <span className="truncate">{previewZipPath}</span>
                        </div>
                      )
                    ) : (
                      <div className="pl-[34px] text-[10px] font-sans text-[var(--label-secondary)]">
                        {t(
                          "ZIP automático desativado (ativar no card Compactar ao concluir).",
                          "Auto ZIP disabled (enable in Compress after build)."
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-[6px] pl-[14px] text-[var(--label-primary)] truncate">
                      <span className="text-[var(--label-secondary)]">
                        {oc.createZip && zipInsideGroup ? "├─" : "└─"}
                      </span>
                      <Folder className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                      <span className="truncate">{relFolderName}</span>
                    </div>
                    {oc.createZip && (
                      <div className="flex items-center gap-[6px] pl-[14px] text-[var(--label-primary)] truncate">
                        <span className="text-[var(--label-secondary)]">└─</span>
                        <FileArchive className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
                        <span className="truncate">
                          {zipInsideGroup ? relZipName : previewZipPath}
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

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
              {ZIP_TOKENS.map((tok) => (
                <button
                  key={tok}
                  type="button"
                  onClick={() => insertTokenInto("zipNamePattern", oc.zipNamePattern, tok)}
                  className="rounded-[8px] bg-[var(--fill-tertiary)] border border-[var(--divider)] px-[8px] py-[3px] font-mono-code text-[10px] leading-[14px] text-[var(--label-secondary)] hover:text-[var(--profile-ink)] cursor-pointer transition-colors"
                >
                  {tok}
                </button>
              ))}
            </div>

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
                  ? `${t("Prévia ZIP", "ZIP preview")}: ${previewZipPath}`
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
              label={t("Pasta original", "Original folder")}
              value={t("Sempre preservada", "Always preserved")}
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
          {t(
            "O ZIP é adicional: a pasta original da build nunca é apagada ao compactar.",
            "The ZIP archive is optional and additive: the original build folder is never deleted after compression."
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
