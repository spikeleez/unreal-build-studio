import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Cloud, HardDrive, SlidersHorizontal } from "lucide-react";
import { api } from "../../api/tauri";
import { PlatformBrandIcon } from "../BrandIcons";
import { CloudDriveFolderPicker, DEFAULT_CLOUD_TARGET } from "../CloudDriveFolderPicker";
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
  BuildConfiguration,
  BuildHistoryEntry,
  BuildProfile,
  CloudUploadTarget,
  EngineInstallation,
  GlobalSettings,
  MapSelectionMode,
  OutputDestinationMode,
  ProjectInspection,
} from "../../types/models";
import { resolveEngineForProfile } from "../../utils/format";
import { computeSmartVersionSummary } from "../../utils/smartVersioning";

const PLATFORMS: { id: "Win64" | "Android" | "Linux"; label: string }[] = [
  { id: "Win64", label: "Windows (Win64)" },
  { id: "Android", label: "Android" },
  { id: "Linux", label: "Linux" },
];

const CONFIGURATIONS: BuildConfiguration[] = ["Shipping", "Development", "DebugGame", "Test"];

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
  onChangeProfile,
  onOpenCloudTab,
}) => {
  const { t } = useI18n();
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showOutputPattern, setShowOutputPattern] = useState(false);

  const uc = profile.unrealConfig;
  const oc = profile.outputConfig;
  const sc = profile.steamConfig;
  const cloudTarget: CloudUploadTarget = {
    ...DEFAULT_CLOUD_TARGET,
    ...(oc.cloudTarget ?? {}),
  };
  const isGoogleDriveOutput = cloudTarget.mode === "google_drive";
  const usesAutoTempStaging = isGoogleDriveOutput && cloudTarget.deleteLocalAfterUpload;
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
        {/* Workflow on 1-click from Hub */}
        <div className="flex flex-col gap-[6px]">
          <span className="text-[12px] font-semibold text-[var(--label-secondary)]">
            {t(
              "Ação ao clicar nos ícones de plataforma no Hub",
              "Action when clicking platform icons on the Hub"
            )}
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-[8px]">
            <button
              type="button"
              onClick={() => patchSc({ enabledInPipeline: true })}
              className={`rounded-[10px] border px-[12px] py-[10px] text-left flex flex-col gap-[2px] cursor-pointer transition-all ${
                sc.enabledInPipeline
                  ? "forge-tab-active"
                  : "border-[var(--divider)] bg-[var(--surface-control)] hover:bg-[var(--surface-control-hover)]"
              }`}
            >
              <span
                className={`text-[12.5px] font-semibold ${
                  sc.enabledInPipeline ? "text-[var(--profile-ink)]" : "text-[var(--label-primary)]"
                }`}
              >
                {t("Build + Enviar para Steam", "Build + Upload to Steam")}
              </span>
              <span className="text-[11px] text-[var(--label-secondary)]">
                {t(
                  `Git Sync → UAT ${activePlatform} → ${oc.createZip ? "ZIP → " : ""}Steam (${
                    sc.setLiveBranch || "upload"
                  })`,
                  `Git Sync → UAT ${activePlatform} → ${oc.createZip ? "ZIP → " : ""}Steam (${
                    sc.setLiveBranch || "upload"
                  })`
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={() => patchSc({ enabledInPipeline: false })}
              className={`rounded-[10px] border px-[12px] py-[10px] text-left flex flex-col gap-[2px] cursor-pointer transition-all ${
                !sc.enabledInPipeline
                  ? "forge-tab-active"
                  : "border-[var(--divider)] bg-[var(--surface-control)] hover:bg-[var(--surface-control-hover)]"
              }`}
            >
              <span
                className={`text-[12.5px] font-semibold ${
                  !sc.enabledInPipeline ? "text-[var(--profile-ink)]" : "text-[var(--label-primary)]"
                }`}
              >
                {t("Somente Build Local", "Local Build Only")}
              </span>
              <span className="text-[11px] text-[var(--label-secondary)]">
                {t(
                  `Git Sync → Compilar UAT ${activePlatform} → Pasta${oc.createZip ? " + ZIP" : ""}`,
                  `Git Sync → Compile UAT ${activePlatform} → Folder${oc.createZip ? " + ZIP" : ""}`
                )}
              </span>
            </button>
          </div>
        </div>

        {/* Core Build Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-[10px]">
          <ForgeFieldLabel label={t("Configuração", "Configuration")}>
            <ForgeSelect
              value={uc.configuration}
              onChange={(e) => patchUc({ configuration: e.target.value as BuildConfiguration })}
            >
              {CONFIGURATIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </ForgeSelect>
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

        {/* Output destination mode tabs (Manual PC vs Google Drive) + Folder & ZIP */}
        <div className="flex flex-col gap-[10px]">
          <div className="flex items-center justify-between gap-[10px] flex-wrap">
            <span className="text-[12px] font-semibold text-[var(--label-secondary)]">
              {t("Destino da build (Saída / Output)", "Build destination (Output)")}
            </span>
            <div className="inline-flex items-center gap-[4px] p-[3px] rounded-[10px] border border-[var(--divider)] bg-[var(--fill-tertiary)]">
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
            <div className="rounded-[10px] border border-[var(--profile-accent)]/25 bg-[var(--fill-tertiary)] px-[12px] py-[10px] flex items-start justify-between gap-[10px] flex-wrap">
              <div className="flex flex-col gap-[3px] min-w-0 flex-1">
                <div className="flex items-center gap-[8px] flex-wrap">
                  <span className="text-[12px] font-semibold text-[var(--label-primary)]">
                    {t(
                      "Pasta temporária automática ativa (sem caminho local para configurar)",
                      "Automatic temporary staging active (no local path to configure)"
                    )}
                  </span>
                  <ForgeStatusBadge tone="green">
                    {t("Portátil em equipe", "Team portable")}
                  </ForgeStatusBadge>
                </div>
                <span className="text-[11.5px] leading-[16px] text-[var(--label-secondary)]">
                  {t(
                    "A Unreal empacota em uma pasta temporária segura do Windows (%TEMP%\\UnrealBuildStudio\\CloudStaging), envia direto ao Google Drive e apaga tudo ao concluir. Ao exportar o perfil, funciona direto em qualquer PC.",
                    "Unreal stages into a safe Windows temp folder (%TEMP%\\UnrealBuildStudio\\CloudStaging), uploads directly to Google Drive, and deletes local files upon completion. Exported profiles work out of the box on any PC."
                  )}
                </span>
              </div>
            </div>
          ) : (
            <ForgeFieldLabel
              label={
                isGoogleDriveOutput
                  ? t(
                      "Pasta local (SSD) para manter cópia além do Google Drive",
                      "Local folder (SSD) to keep a copy alongside Google Drive"
                    )
                  : t("Pasta raiz de saída (Output)", "Output root folder")
              }
              hint={
                isGoogleDriveOutput
                  ? t(
                      "A Unreal empacota nesta pasta local e o app envia uma cópia ao Google Drive sem depender do Drive for Desktop.",
                      "Unreal packages into this local folder and the app uploads a copy to Google Drive without Drive for Desktop."
                    )
                  : previewOutDir
                  ? `${t("Saída prevista", "Predicted output")}: ${previewOutDir}`
                  : undefined
              }
            >
              <ForgeTextField
                value={oc.outputRootDir}
                onChange={(e) => patchOc({ outputRootDir: e.target.value })}
                placeholder={settings.defaultBuildsRoot || "D:\\Builds"}
                actionLabel={t("Procurar…", "Browse…")}
                onAction={() => void handlePickOutputRoot()}
              />
            </ForgeFieldLabel>
          )}

          <div className="flex items-center justify-between gap-[10px] flex-wrap">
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
                      "Compactar pacote .zip automaticamente após a build",
                      "Compress .zip archive automatically after build"
                    )
              }
            />
            <button
              type="button"
              onClick={() => setShowOutputPattern((v) => !v)}
              className="text-[11.5px] font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer bg-transparent border-0 p-0"
            >
              {usesAutoTempStaging
                ? showOutputPattern
                  ? t("Ocultar nome do pacote .zip ▴", "Hide .zip naming options ▴")
                  : t("Personalizar nome do pacote .zip ▾", "Customize .zip naming ▾")
                : showOutputPattern
                ? t("Ocultar estrutura de pastas ▴", "Hide folder layout ▴")
                : t("Personalizar estrutura de pastas ▾", "Customize folder layout ▾")}
            </button>
          </div>

          {showOutputPattern && (
            <div className="pt-[6px] border-t border-[var(--divider)]">
              <OutputStructureConfigurator
                profile={profile}
                settings={settings}
                previewRootDir={previewRootDir}
                previewGroupDir={previewGroupDir}
                previewOutDir={previewOutDir}
                previewZipPath={previewZipPath}
                onChangeOutputConfig={patchOc}
                onPickOutputRoot={() => void handlePickOutputRoot()}
              />
            </div>
          )}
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
