import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Cloud, HardDrive, SlidersHorizontal } from "lucide-react";
import { api } from "../../api/tauri";
import { PlatformBrandIcon } from "../BrandIcons";
import { BuildConfigMultiSelect } from "../BuildConfigMultiSelect";
import { CloudDriveFolderPicker, DEFAULT_CLOUD_TARGET } from "../CloudDriveFolderPicker";
import type { ConfigLayoutPreview } from "../../app/hooks/useLivePreviews";
import {
  ConfigVariantOptions,
  getSelectedConfigVariant,
  resolveConfigVariantSelectValue,
  withConfigVariant,
} from "../ConfigVariants";
import {
  ForgeCheckbox,
  ForgeFieldLabel,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeTextField,
} from "../ForgeUI";
import { OutputStructureConfigurator } from "../OutputStructureConfigurator";
import { useI18n } from "../../i18n";
import type {
  BuildHistoryEntry,
  BuildProfile,
  CloudUploadTarget,
  EngineInstallation,
  GlobalSettings,
  MapSelectionMode,
  OutputDestinationMode,
  ProjectInspection,
} from "../../types/models";
import {
  getSelectedConfigurations,
  withSelectedConfigurations,
} from "../../utils/buildConfigurations";
import { resolveEngineForProfile } from "../../utils/format";
import { computeSmartVersionSummary } from "../../utils/smartVersioning";

const PLATFORMS: { id: "Win64" | "Android" | "Linux"; label: string }[] = [
  { id: "Win64", label: "Windows (Win64)" },
  { id: "Android", label: "Android" },
  { id: "Linux", label: "Linux" },
];

export interface ProjectBuildPanelProps {
  profile: BuildProfile;
  settings: GlobalSettings;
  engines: EngineInstallation[];
  inspection: ProjectInspection | null;
  history: BuildHistoryEntry[];
  previewRootDir: string;
  previewGroupDir: string | null;
  previewOutDir: string;
  previewZipPath: string;
  previewConfigLayouts?: ConfigLayoutPreview[];
  onChangeProfile: (updated: BuildProfile) => void;
  onOpenCloudTab: () => void;
}

export const ProjectBuildPanel: React.FC<ProjectBuildPanelProps> = ({
  profile,
  settings,
  engines,
  inspection,
  history,
  previewRootDir,
  previewGroupDir,
  previewOutDir,
  previewZipPath,
  previewConfigLayouts,
  onChangeProfile,
  onOpenCloudTab,
}) => {
  const { t } = useI18n();
  const [showAdvanced, setShowAdvanced] = useState(false);

  const uc = profile.unrealConfig;
  const oc = profile.outputConfig;
  const sc = profile.steamConfig;
  const cloudTarget: CloudUploadTarget = {
    ...DEFAULT_CLOUD_TARGET,
    ...(oc.cloudTarget ?? {}),
  };
  const isGoogleDriveOutput = cloudTarget.mode === "google_drive";
  const usesAutoTempStaging = isGoogleDriveOutput && cloudTarget.deleteLocalAfterUpload;
  const deleteFolderAfterZip = oc.deleteFolderAfterZip !== false;
  const selectedConfigs = useMemo(() => getSelectedConfigurations(uc), [uc]);
  const handleSelectOutputMode = (mode: OutputDestinationMode) => {
    const firstCloudSetup =
      mode === "google_drive" &&
      cloudTarget.mode !== "google_drive" &&
      !cloudTarget.accountId &&
      !cloudTarget.driveId;
    patchOc({
      cloudTarget: {
        ...cloudTarget,
        mode,
        ...(firstCloudSetup ? { deleteLocalAfterUpload: true } : {}),
      },
      ...(mode === "google_drive" && !oc.createZip ? { createZip: true } : {}),
    });
  };

  const activePlatform: "Win64" | "Android" | "Linux" =
    uc.platform === "Android" || uc.platform === "Linux" ? uc.platform : "Win64";

  const matchedEngine = useMemo(
    () => resolveEngineForProfile(profile, engines, inspection?.engineAssociation || ""),
    [profile, engines, inspection?.engineAssociation]
  );

  const versionSummary = useMemo(
    () => computeSmartVersionSummary(profile, history),
    [profile, history]
  );

  const targets = useMemo(() => {
    const discovered = (inspection?.targets || []).filter(
      (trg) => trg.targetType !== "Editor" && trg.targetType !== "Program"
    );
    if (discovered.length > 0) return discovered;
    return [{ name: inspection?.projectName || "Game", targetType: "Game" }];
  }, [inspection?.targets, inspection?.projectName]);

  const configVariants = inspection?.configVariants ?? [];
  const selectedVariant = getSelectedConfigVariant(profile);
  const discoveredMaps = inspection?.maps ?? [];

  const patchUc = (partial: Partial<BuildProfile["unrealConfig"]>) => {
    onChangeProfile({ ...profile, unrealConfig: { ...uc, ...partial } });
  };

  const patchOc = (partial: Partial<BuildProfile["outputConfig"]>) => {
    onChangeProfile({ ...profile, outputConfig: { ...oc, ...partial } });
  };

  const patchSc = (partial: Partial<BuildProfile["steamConfig"]>) => {
    onChangeProfile({ ...profile, steamConfig: { ...sc, ...partial } });
  };

  const handlePickOutputRoot = async () => {
    const picked = await api.pickFolder(
      t("Selecionar pasta raiz de saída das builds", "Select build output root folder"),
      oc.outputRootDir || settings.defaultBuildsRoot || undefined
    );
    if (picked) patchOc({ outputRootDir: picked });
  };

  const toggleMap = (pkgPath: string) => {
    const exists = uc.selectedMaps.includes(pkgPath);
    const next = exists
      ? uc.selectedMaps.filter((m) => m !== pkgPath)
      : [...uc.selectedMaps, pkgPath];
    patchUc({ selectedMaps: next, mapSelectionMode: "selected" });
  };

  return (
    <div className="flex flex-col gap-[15px]">
      {/* Platform Preset Bar + Preflight Strip */}
      <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--modal-panel)] px-[14px] py-[10px] flex items-center justify-between gap-[10px] flex-wrap">
        <div className="flex items-center gap-[6px] flex-wrap">
          <span className="text-[11.5px] font-semibold text-[var(--label-secondary)] pr-[4px]">
            {t("Plataforma padrão:", "Default platform:")}
          </span>
          {PLATFORMS.map((pl) => {
            const active = activePlatform === pl.id;
            return (
              <button
                key={pl.id}
                type="button"
                onClick={() => patchUc({ platform: pl.id })}
                className={`h-[30px] px-[11px] rounded-[8px] border text-[11.5px] font-medium flex items-center gap-[6px] cursor-pointer transition-all ${
                  active
                    ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                    : "border-[var(--divider)] bg-[var(--surface-control)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                }`}
              >
                <PlatformBrandIcon platform={pl.id} className="w-[14px] h-[14px]" />
                {pl.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-[6px] flex-wrap">
          <ForgeStatusBadge tone={matchedEngine ? "green" : "red"}>
            {matchedEngine ? `● UE ${matchedEngine.version}` : t("● Sem Engine", "● No Engine")}
          </ForgeStatusBadge>
          <ForgeStatusBadge tone="neutral">
            {uc.mapSelectionMode === "selected"
              ? t(`${uc.selectedMaps.length} mapas`, `${uc.selectedMaps.length} maps`)
              : uc.mapSelectionMode === "cook_all"
              ? t("Cook All", "Cook All")
              : t("Mapas do .ini", ".ini maps")}
          </ForgeStatusBadge>
          <ForgeStatusBadge tone="accent" className="font-mono-code">
            {t("Próx:", "Next:")} v{versionSummary.nextVersion} #{versionSummary.nextBuildNumber}
          </ForgeStatusBadge>
          {selectedConfigs.length > 1 && (
            <ForgeStatusBadge tone="cyan">
              {t(
                `${selectedConfigs.length} configs em fila`,
                `${selectedConfigs.length} configs queued`
              )}
            </ForgeStatusBadge>
          )}
          {isGoogleDriveOutput && (
            <ForgeStatusBadge tone={cloudTarget.isSharedDrive ? "green" : "cyan"}>
              <Cloud className="w-[12px] h-[12px]" />
              {cloudTarget.isSharedDrive
                ? t("Drive Compartilhado", "Shared Drive")
                : t("Google Drive", "Google Drive")}
            </ForgeStatusBadge>
          )}
        </div>
      </div>

      {/* Main Options Card */}
      <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--modal-panel)] p-[16px] flex flex-col gap-[14px]">
        {/* Core Build Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[10px]">
          <ForgeFieldLabel label={t("Fluxo da Build", "Build Flow")}>
            <ForgeSelect
              value={sc.enabledInPipeline ? "build_steam" : "build_only"}
              onChange={(e) =>
                patchSc({ enabledInPipeline: e.target.value === "build_steam" })
              }
            >
              <option value="build_steam">
                {sc.setLiveBranch
                  ? t(
                      `Build + Steam (${sc.setLiveBranch})`,
                      `Build + Steam (${sc.setLiveBranch})`
                    )
                  : t("Build + Enviar para Steam", "Build + Upload to Steam")}
              </option>
              <option value="build_only">
                {t("Somente Build", "Build Only")}
              </option>
            </ForgeSelect>
          </ForgeFieldLabel>

          <ForgeFieldLabel label={t("Configuração", "Configuration")}>
            <BuildConfigMultiSelect
              selected={selectedConfigs}
              onChange={(next) => onChangeProfile(withSelectedConfigurations(profile, next))}
            />
          </ForgeFieldLabel>

          <ForgeFieldLabel label={t("Target Unreal", "Unreal Target")}>
            <ForgeSelect
              value={uc.targetName || targets[0]?.name || ""}
              onChange={(e) => patchUc({ targetName: e.target.value })}
            >
              {targets.map((trg) => (
                <option key={trg.name} value={trg.name}>
                  {trg.name} ({trg.targetType})
                </option>
              ))}
            </ForgeSelect>
          </ForgeFieldLabel>

          <ForgeFieldLabel label={t("Variante de Config", "Config Variant")}>
            <ForgeSelect
              value={resolveConfigVariantSelectValue(configVariants, selectedVariant)}
              onChange={(e) => onChangeProfile(withConfigVariant(profile, e.target.value))}
            >
              <ConfigVariantOptions
                variants={configVariants}
                value={selectedVariant}
              />
            </ForgeSelect>
          </ForgeFieldLabel>
        </div>

        {/* Unified Build Output Section (Destination + Format + Always-Visible Live Preview) */}
        <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-tertiary)]/45 p-[13px] flex flex-col gap-[12px]">
          <div className="flex items-center justify-between gap-[10px] flex-wrap">
            <div className="flex flex-col gap-[1px]">
              <span className="text-[12.5px] font-semibold text-[var(--label-primary)]">
                {t("Saída da Build (Output)", "Build Output")}
              </span>
              <span className="text-[11px] text-[var(--label-secondary)]">
                {t(
                  "Defina onde salvar, compactação em .zip e organização de pastas (salvo no perfil e no repo).",
                  "Set destination, .zip compression, and folder layout (saved in profile & repo config)."
                )}
              </span>
            </div>

            <div className="inline-flex items-center gap-[4px] p-[3px] rounded-[10px] border border-[var(--divider)] bg-[var(--fill-primary)]">
              <button
                type="button"
                onClick={() => handleSelectOutputMode("manual")}
                className={`h-[28px] px-[10px] rounded-[7px] text-[11.5px] font-medium inline-flex items-center gap-[6px] cursor-pointer transition-all border ${
                  !isGoogleDriveOutput
                    ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                    : "border-transparent text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                }`}
              >
                <HardDrive className="w-[13px] h-[13px]" />
                {t("Manual (PC)", "Manual (PC)")}
              </button>
              <button
                type="button"
                onClick={() => handleSelectOutputMode("google_drive")}
                className={`h-[28px] px-[10px] rounded-[7px] text-[11.5px] font-medium inline-flex items-center gap-[6px] cursor-pointer transition-all border ${
                  isGoogleDriveOutput
                    ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                    : "border-transparent text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                }`}
              >
                <Cloud className="w-[13px] h-[13px]" />
                Google Drive
              </button>
              <span
                title={t(
                  "Suporte a Dropbox será adicionado em uma atualização futura.",
                  "Dropbox support will be added in a future update."
                )}
                className="h-[28px] px-[9px] rounded-[7px] text-[11px] text-[var(--label-tertiary)] inline-flex items-center gap-[5px] opacity-60 select-none"
              >
                Dropbox · {t("Em breve", "Soon")}
              </span>
            </div>
          </div>

          {isGoogleDriveOutput && (
            <CloudDriveFolderPicker
              accounts={settings.cloudAccounts ?? []}
              target={cloudTarget}
              onChange={(next) => patchOc({ cloudTarget: next })}
              onOpenCloudTab={onOpenCloudTab}
            />
          )}

          {usesAutoTempStaging ? (
            <div className="rounded-[9px] border border-[var(--profile-accent)]/25 bg-[var(--fill-primary)]/70 px-[11px] py-[8px] flex items-center justify-between gap-[10px] flex-wrap">
              <span className="text-[11.5px] leading-[16px] text-[var(--label-secondary)]">
                <strong className="font-semibold text-[var(--label-primary)]">
                  {t("Pasta temporária automática ativa:", "Auto temp staging active:")}
                </strong>{" "}
                {t(
                  "empacota em %TEMP%, envia ao Google Drive nas subpastas abaixo e apaga tudo do PC ao concluir.",
                  "stages in %TEMP%, uploads to Google Drive using the folders below, and cleans local files when done."
                )}
              </span>
              <ForgeStatusBadge tone="green">
                {t("Portátil em equipe", "Team portable")}
              </ForgeStatusBadge>
            </div>
          ) : (
            <ForgeFieldLabel
              label={
                isGoogleDriveOutput
                  ? t(
                      "Pasta local (SSD) para manter cópia além do Google Drive",
                      "Local folder (SSD) to keep a copy alongside Google Drive"
                    )
                  : t("Pasta raiz de saída no PC", "Local output root folder")
              }
            >
              <ForgeTextField
                value={oc.outputRootDir}
                onChange={(e) => patchOc({ outputRootDir: e.target.value })}
                placeholder={settings.defaultBuildsRoot || "D:\\Builds"}
                actionLabel={t("Alterar…", "Browse…")}
                onAction={() => void handlePickOutputRoot()}
              />
            </ForgeFieldLabel>
          )}

          {/* Compression & Cleanup Options */}
          <div className="flex flex-col gap-[7px]">
            <ForgeCheckbox
              checked={oc.createZip}
              onChange={(v) => patchOc({ createZip: v })}
              label={
                isGoogleDriveOutput
                  ? t(
                      "Compactar pacote .zip antes de enviar ao Google Drive (recomendado)",
                      "Compress .zip archive before uploading to Google Drive (recommended)"
                    )
                  : t(
                      "Compactar build em arquivo .zip automaticamente",
                      "Compress build into a .zip archive automatically"
                    )
              }
            />

            {oc.createZip && !usesAutoTempStaging && (
              <div className="pl-[22px]">
                <ForgeCheckbox
                  checked={deleteFolderAfterZip}
                  onChange={(v) => patchOc({ deleteFolderAfterZip: v })}
                  label={t(
                    "Apagar pasta descompactada após gerar o .zip (mantém só o .zip e economiza espaço)",
                    "Delete uncompressed folder after creating .zip (keeps .zip only to save disk space)"
                  )}
                />
              </div>
            )}
          </div>

          {/* Always-visible Live Preview + 1-click Naming Editor */}
          <OutputStructureConfigurator
            profile={profile}
            settings={settings}
            previewRootDir={previewRootDir}
            previewGroupDir={previewGroupDir}
            previewOutDir={previewOutDir}
            previewZipPath={previewZipPath}
            previewConfigLayouts={previewConfigLayouts}
            onChangeOutputConfig={patchOc}
            onPickOutputRoot={() => void handlePickOutputRoot()}
            hideRootInput={true}
            showZipCheckbox={false}
          />
        </div>

        {/* Collapsible Maps + UAT Flags (replaces separate Maps & Advanced tabs!) */}
        <div className="rounded-[11px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[12px] flex flex-col gap-[10px]">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full flex items-center justify-between gap-[10px] cursor-pointer bg-transparent border-0 p-0 text-left"
          >
            <div className="flex items-center gap-[8px] flex-wrap">
              {showAdvanced ? (
                <ChevronDown className="w-[14px] h-[14px] text-[var(--profile-ink)]" />
              ) : (
                <ChevronRight className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
              )}
              <SlidersHorizontal className="w-[14px] h-[14px] text-[var(--profile-ink)]" />
              <span className="text-[12.5px] font-semibold text-[var(--label-primary)]">
                {t("Mapas, Flags UAT & Opções Avançadas", "Maps, UAT Flags & Advanced Options")}
              </span>
            </div>
            <div className="flex items-center gap-[6px] flex-wrap">
              <ForgeStatusBadge tone="neutral" className="font-mono-code">
                {[uc.pak ? "-pak" : null, uc.iostore ? "-iostore" : null, uc.clean ? "-clean" : null]
                  .filter(Boolean)
                  .join(" ") || "UAT"}
              </ForgeStatusBadge>
              <span className="text-[11px] font-semibold text-[var(--profile-ink)]">
                {showAdvanced ? t("Recolher", "Collapse") : t("Expandir", "Expand")}
              </span>
            </div>
          </button>

          {showAdvanced && (
            <div className="flex flex-col gap-[12px] pt-[10px] border-t border-[var(--divider)]">
              {/* Maps section */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
                <ForgeFieldLabel label={t("Seleção de mapas", "Map selection mode")}>
                  <ForgeSelect
                    value={uc.mapSelectionMode}
                    onChange={(e) =>
                      patchUc({ mapSelectionMode: e.target.value as MapSelectionMode })
                    }
                  >
                    <option value="ini_default">
                      {t("Padrão do DefaultGame.ini", "DefaultGame.ini defaults")}
                    </option>
                    <option value="selected">
                      {t("Mapas selecionados manualmente", "Manually selected maps")}
                    </option>
                    <option value="cook_all">
                      {t("Cozinhar todo o conteúdo (Cook All)", "Cook all content")}
                    </option>
                    <option value="maps_only">
                      {t("Todos os mapas do projeto", "All project maps")}
                    </option>
                  </ForgeSelect>
                </ForgeFieldLabel>

                <ForgeFieldLabel label={t("Argumentos extras UAT", "Extra UAT arguments")}>
                  <ForgeTextField
                    value={uc.additionalBuildOptions}
                    onChange={(e) => patchUc({ additionalBuildOptions: e.target.value })}
                    placeholder="-nocompileeditor -nodebuginfo"
                  />
                </ForgeFieldLabel>
              </div>

              {uc.mapSelectionMode === "selected" && discoveredMaps.length > 0 && (
                <div className="flex flex-wrap gap-[6px] max-h-[120px] overflow-y-auto p-[8px] rounded-[9px] border border-[var(--divider)] bg-[var(--surface-code)]">
                  {discoveredMaps.map((m) => {
                    const checked = uc.selectedMaps.includes(m.packagePath);
                    return (
                      <button
                        key={m.packagePath}
                        type="button"
                        onClick={() => toggleMap(m.packagePath)}
                        className={`px-[9px] py-[4px] rounded-[7px] border text-[11px] font-mono-code cursor-pointer transition-colors ${
                          checked
                            ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                            : "border-[var(--divider)] bg-[var(--surface-control)] text-[var(--label-secondary)]"
                        }`}
                      >
                        {checked ? "✓ " : ""}
                        {m.name}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Common UAT checkboxes */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-[8px]">
                <ForgeCheckbox
                  checked={uc.pak}
                  onChange={(v) => patchUc({ pak: v })}
                  label="-pak"
                />
                <ForgeCheckbox
                  checked={uc.iostore}
                  onChange={(v) => patchUc({ iostore: v })}
                  label="-iostore"
                />
                <ForgeCheckbox
                  checked={uc.compressed}
                  onChange={(v) => patchUc({ compressed: v })}
                  label="-compressed"
                />
                <ForgeCheckbox
                  checked={uc.clean}
                  onChange={(v) => patchUc({ clean: v })}
                  label={t("Clean Build (-clean)", "Clean Build (-clean)")}
                />
                <ForgeCheckbox
                  checked={uc.incrementalCook}
                  onChange={(v) => patchUc({ incrementalCook: v })}
                  label={t("Cook Incremental", "Incremental Cook")}
                />
                <ForgeCheckbox
                  checked={uc.noDebugInfo}
                  onChange={(v) => patchUc({ noDebugInfo: v })}
                  label="-nodebuginfo"
                />
                <ForgeCheckbox
                  checked={uc.prereqs}
                  onChange={(v) => patchUc({ prereqs: v })}
                  label="-prereqs"
                />
                <ForgeCheckbox
                  checked={uc.distribution}
                  onChange={(v) => patchUc({ distribution: v })}
                  label="-distribution"
                />
                <ForgeCheckbox
                  checked={uc.skipCookingEditorContent}
                  onChange={(v) => patchUc({ skipCookingEditorContent: v })}
                  label="Skip Editor Content"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
