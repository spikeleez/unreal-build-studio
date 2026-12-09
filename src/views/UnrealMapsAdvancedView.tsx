import React, { useMemo, useState } from "react";
import { useI18n } from "../i18n";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import type {
  BuildConfiguration,
  BuildProfile,
  EngineInstallation,
  GitRepoStatus,
  MapSelectionMode,
  ProfileSecretsStatus,
  ProjectInspection,
} from "../types/models";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeCheckbox,
  ForgeFieldLabel,
  ForgeFooterBar,
  ForgeKeyValue,
  ForgePageHeader,
  ForgeRadio,
  ForgeSearchField,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeSwitch,
  ForgeTextField,
  type ScreenId,
} from "../components/ForgeUI";
import {
  buildSteamRecommendedUnrealConfig,
  resolveEngineForProfile,
} from "../utils/format";
import { AutomationSettingsCard } from "../components/AutomationEditors";
import { ConfigVariantsCard } from "../components/ConfigVariants";

export const UnrealView: React.FC<{
  profile: BuildProfile;
  engines: EngineInstallation[];
  inspection: ProjectInspection | null;
  onChangeProfile: (p: BuildProfile) => void;
  onNavigate: (s: ScreenId) => void;
}> = ({ profile, engines, inspection, onChangeProfile, onNavigate }) => {
  const { t, isEn } = useI18n();
  const uc = profile.unrealConfig;
  const activeEngine = resolveEngineForProfile(
    profile,
    engines,
    inspection?.engineAssociation || ""
  );

  const patchUc = (partial: Partial<BuildProfile["unrealConfig"]>) => {
    onChangeProfile({
      ...profile,
      unrealConfig: { ...uc, ...partial },
    });
  };

  const applySteamPreset = () => {
    onChangeProfile({
      ...profile,
      unrealConfig: buildSteamRecommendedUnrealConfig(uc, {
        forceShipping: true,
      }),
      steamConfig: {
        ...profile.steamConfig,
        removeSteamAppIdTxt: true,
      },
    });
  };

  // Detect downgrade warning if selected engine < project association
  const versionWarning = useMemo(() => {
    const assoc = (inspection?.engineAssociation || "").trim();
    if (!assoc || !activeEngine || activeEngine.majorVersion <= 0) return null;
    const parts = assoc.split(".");
    if (parts.length < 2) return null;
    const projMaj = Number(parts[0]);
    const projMin = Number(parts[1]);
    if (!Number.isFinite(projMaj) || !Number.isFinite(projMin)) return null;
    if (
      activeEngine.majorVersion < projMaj ||
      (activeEngine.majorVersion === projMaj && activeEngine.minorVersion < projMin)
    ) {
      return t(
        `Atenção: o projeto pede Unreal ${assoc}, mas você selecionou ${activeEngine.version}. Compilar em versão inferior pode falhar ou corromper assets.`,
        `Warning: this project requires Unreal ${assoc}, but you selected ${activeEngine.version}. Compiling with an older version may fail or corrupt assets.`
      );
    }
    return null;
  }, [inspection?.engineAssociation, activeEngine, t]);

  const gameTargets =
    inspection?.targets.filter((tg) => tg.targetType === "Game" || tg.targetType === "Client") ??
    [];
  const serverTargets =
    inspection?.targets.filter((tg) => tg.targetType === "Server") ?? [];

  const cookPrepLabel =
    uc.stepBuild && uc.stepCook && uc.stepStage && uc.stepPackage && uc.stepArchive
      ? "full"
      : !uc.stepCook
      ? "nocook"
      : "custom";

  const mapsSummary =
    uc.mapSelectionMode === "cook_all"
      ? t("Todo o conteúdo do projeto (cook all)", "All project content (cook all)")
      : uc.mapSelectionMode === "ini_default"
      ? t("Usar padrão de DefaultEngine.ini", "Use DefaultEngine.ini default")
      : uc.selectedMaps.length > 0
      ? t(
          `${uc.selectedMaps.length} ${
            uc.selectedMaps.length === 1 ? "mapa selecionado" : "mapas selecionados"
          }`,
          `${uc.selectedMaps.length} ${
            uc.selectedMaps.length === 1 ? "map selected" : "maps selected"
          }`
        )
      : t(
          "Nenhum mapa selecionado (usará padrão do INI)",
          "No maps selected (will use INI default)"
        );

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb="WORKSPACE   /   UNREAL ENGINE"
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
        title={t("Do projeto ao pacote.", "From project to packaged build.")}
        subtitle={t(
          "Configure o BuildCookRun sem abrir o editor ou o terminal.",
          "Configure BuildCookRun without opening the editor or command prompt."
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
              {t("Engine e projeto", "Engine and project")}
            </h2>

            <ForgeFieldLabel
              label={t("Engine selecionada", "Selected engine")}
              hint={
                activeEngine
                  ? `${activeEngine.installDir} · ${
                      inspection?.projectName || t("Projeto", "Project")
                    }.uproject ${t("associado à", "associated with")} ${
                      inspection?.engineAssociation || "—"
                    }`
                  : t(
                      "Nenhuma Unreal Engine encontrada localmente.",
                      "No Unreal Engine installation found locally."
                    )
              }
            >
              <ForgeSelect
                value={profile.engineIdOverride || ""}
                onChange={(e) =>
                  onChangeProfile({
                    ...profile,
                    engineIdOverride: e.target.value || null,
                  })
                }
              >
                <option value="">
                  {t("Automática por .uproject", "Auto from .uproject")} (
                  {activeEngine ? `UE ${activeEngine.version}` : "auto"})
                </option>
                {engines.map((eng) => (
                  <option key={eng.installDir} value={eng.id}>
                    {eng.name} ·{" "}
                    {eng.source === "custom" ? "Manual" : t("Local", "Local")} (
                    {eng.installDir})
                  </option>
                ))}
              </ForgeSelect>
            </ForgeFieldLabel>

            {versionWarning && (
              <ForgeCallout tone="yellow">{versionWarning}</ForgeCallout>
            )}

            <div className="grid grid-cols-2 gap-[12px]">
              <ForgeFieldLabel label={t("Plataforma", "Platform")}>
                <ForgeSelect
                  value={uc.platform}
                  onChange={(e) => patchUc({ platform: e.target.value })}
                >
                  <option value="Win64">Windows (Win64)</option>
                  <option value="Linux">Linux</option>
                  <option value="LinuxArm64">Linux ARM64</option>
                  <option value="Mac">macOS</option>
                </ForgeSelect>
              </ForgeFieldLabel>

              <ForgeFieldLabel label={t("Configuração", "Configuration")}>
                <ForgeSelect
                  value={uc.configuration}
                  onChange={(e) =>
                    patchUc({ configuration: e.target.value as BuildConfiguration })
                  }
                >
                  <option value="Shipping">Shipping</option>
                  <option value="Development">Development</option>
                  <option value="DebugGame">DebugGame</option>
                  <option value="Test">Test</option>
                </ForgeSelect>
              </ForgeFieldLabel>
            </div>

            <div className="grid grid-cols-2 gap-[12px]">
              <ForgeFieldLabel label="Target">
                {gameTargets.length > 0 ? (
                  <ForgeSelect
                    value={uc.targetName || gameTargets[0].name}
                    onChange={(e) => patchUc({ targetName: e.target.value })}
                  >
                    {gameTargets.map((tg) => (
                      <option key={tg.name} value={tg.name}>
                        {tg.name} ({tg.targetType})
                      </option>
                    ))}
                  </ForgeSelect>
                ) : (
                  <ForgeTextField
                    value={uc.targetName}
                    onChange={(e) => patchUc({ targetName: e.target.value })}
                    placeholder={
                      inspection?.projectName || t("Padrão do projeto", "Project default")
                    }
                  />
                )}
              </ForgeFieldLabel>

              <ForgeFieldLabel label={t("Distribuição final", "Distribution flag")}>
                <ForgeSelect
                  value={uc.distribution ? "dist" : "std"}
                  onChange={(e) => patchUc({ distribution: e.target.value === "dist" })}
                >
                  <option value="std">
                    {t("Padrão (-nodebug / staging)", "Standard (-nodebug / staging)")}
                  </option>
                  <option value="dist">
                    {t("Publicação (-distribution)", "Distribution (-distribution)")}
                  </option>
                </ForgeSelect>
              </ForgeFieldLabel>
            </div>

            <div className="flex items-center justify-between pt-[4px] border-t border-[var(--divider)]">
              <span className="text-[12px] text-[var(--label-secondary)]">
                {t("Compilar Dedicated Server junto", "Build Dedicated Server as well")}
              </span>
              <ForgeSwitch
                checked={uc.buildServerAlso}
                onChange={(v) => patchUc({ buildServerAlso: v })}
                onText={t("Sim", "Yes")}
                offText={t("Não", "No")}
              />
            </div>

            {uc.buildServerAlso && (
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-[8px] pt-[4px]">
                <ForgeFieldLabel label={t("Plataforma Server", "Server platform")}>
                  <ForgeSelect
                    value={uc.serverPlatform}
                    onChange={(e) => patchUc({ serverPlatform: e.target.value })}
                  >
                    <option value="Linux">Linux</option>
                    <option value="Win64">Win64</option>
                  </ForgeSelect>
                </ForgeFieldLabel>
                <ForgeFieldLabel label={t("Config Server", "Server config")}>
                  <ForgeSelect
                    value={uc.serverConfiguration}
                    onChange={(e) =>
                      patchUc({
                        serverConfiguration: e.target.value as BuildConfiguration,
                      })
                    }
                  >
                    <option value="Shipping">Shipping</option>
                    <option value="Development">Development</option>
                  </ForgeSelect>
                </ForgeFieldLabel>
                <ForgeFieldLabel label={t("Target Server", "Server target")}>
                  {serverTargets.length > 0 ? (
                    <ForgeSelect
                      value={uc.serverTargetName || serverTargets[0].name}
                      onChange={(e) => patchUc({ serverTargetName: e.target.value })}
                    >
                      {serverTargets.map((tg) => (
                        <option key={tg.name} value={tg.name}>
                          {tg.name}
                        </option>
                      ))}
                    </ForgeSelect>
                  ) : (
                    <ForgeTextField
                      value={uc.serverTargetName}
                      onChange={(e) => patchUc({ serverTargetName: e.target.value })}
                      placeholder="ServerTarget"
                    />
                  )}
                </ForgeFieldLabel>
              </div>
            )}
          </ForgeCard>

          {/* Card 2 */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Conteúdo e cook", "Content and cooking")}
            </h2>

            <ForgeFieldLabel label={t("Modo de preparação", "Build pipeline mode")}>
              <ForgeSelect
                value={cookPrepLabel}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "full") {
                    patchUc({
                      stepBuild: true,
                      stepCook: true,
                      stepStage: true,
                      stepPackage: true,
                      stepArchive: true,
                    });
                  } else if (val === "nocook") {
                    patchUc({
                      stepBuild: true,
                      stepCook: false,
                      stepStage: true,
                      stepPackage: true,
                      stepArchive: true,
                    });
                  }
                }}
              >
                <option value="full">
                  By the Book · Build + Cook + Stage + Archive
                </option>
                <option value="nocook">
                  {t(
                    "Sem Cook (reutilizar conteúdo pronto)",
                    "No Cook (reuse pre-cooked content)"
                  )}
                </option>
                <option value="custom">
                  {t(
                    "Etapas personalizadas (Parâmetros avançados)",
                    "Custom steps (Advanced parameters)"
                  )}
                </option>
              </ForgeSelect>
            </ForgeFieldLabel>

            <ForgeFieldLabel label={t("Mapas incluídos", "Included maps")}>
              <ForgeTextField value={mapsSummary} readOnly />
            </ForgeFieldLabel>

            <div className="flex items-center gap-[10px]">
              <ForgeButton onClick={() => onNavigate("maps")}>
                {t(
                  `Escolher mapas (${inspection?.maps.length ?? 0} disponíveis)`,
                  `Pick maps (${inspection?.maps.length ?? 0} available)`
                )}
              </ForgeButton>
            </div>

            <div className="flex flex-col gap-[7px] py-[2px]">
              <ForgeRadio
                selected={uc.mapSelectionMode === "selected"}
                onSelect={() => patchUc({ mapSelectionMode: "selected" })}
                label={t(
                  "Apenas mapas selecionados (-MapsToCook)",
                  "Selected maps only (-MapsToCook)"
                )}
              />
              <ForgeRadio
                selected={uc.mapSelectionMode === "maps_only"}
                onSelect={() => patchUc({ mapSelectionMode: "maps_only" })}
                label={t(
                  "Mapas selecionados sem assets extras (-MapsOnly)",
                  "Selected maps without extra assets (-MapsOnly)"
                )}
              />
              <ForgeRadio
                selected={uc.mapSelectionMode === "cook_all"}
                onSelect={() => patchUc({ mapSelectionMode: "cook_all" })}
                label={t(
                  "Todo o conteúdo do projeto (-CookAll)",
                  "All project content (-CookAll)"
                )}
              />
              <ForgeRadio
                selected={uc.mapSelectionMode === "ini_default"}
                onSelect={() => patchUc({ mapSelectionMode: "ini_default" })}
                label={t(
                  "Seguir lista padrão do DefaultEngine.ini",
                  "Follow DefaultEngine.ini map list"
                )}
              />
            </div>

            <ForgeFieldLabel label={t("Culturas / localização (-cookcultures)", "Cultures / localization (-cookcultures)")}>
              <ForgeTextField
                value={uc.culturesToCook}
                onChange={(e) => patchUc({ culturesToCook: e.target.value })}
                placeholder={t(
                  "Ex: pt-BR+en (vazio = padrão do projeto)",
                  "e.g. pt-BR+en (empty = project default)"
                )}
              />
            </ForgeFieldLabel>
          </ForgeCard>

          {/* Card 3 */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Empacotamento", "Packaging")}
            </h2>

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">Pak (-pak)</span>
              <ForgeSwitch checked={uc.pak} onChange={(v) => patchUc({ pak: v })} />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">
                Io Store (-iostore)
              </span>
              <ForgeSwitch
                checked={uc.iostore}
                onChange={(v) => patchUc({ iostore: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">
                {t("Compressão de pacotes (-compressed)", "Package compression (-compressed)")}
              </span>
              <ForgeSwitch
                checked={uc.compressed}
                onChange={(v) => patchUc({ compressed: v })}
                onText={t("Ativada", "Enabled")}
                offText={t("Desativada", "Disabled")}
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">
                {t("Pré-requisitos (-prereqs)", "Prerequisites (-prereqs)")}
              </span>
              <ForgeSwitch
                checked={uc.prereqs}
                onChange={(v) => patchUc({ prereqs: v })}
                onText={t("Incluir", "Include")}
                offText={t("Omitir", "Omit")}
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">
                {t("Remover símbolos de debug (-nodebuginfo)", "Strip debug symbols (-nodebuginfo)")}
              </span>
              <ForgeSwitch
                checked={uc.noDebugInfo}
                onChange={(v) => patchUc({ noDebugInfo: v })}
              />
            </div>

            <ForgeKeyValue
              label={t("Separar símbolos PDB (-separatedebuginfo)", "Separate PDB symbols (-separatedebuginfo)")}
              value={
                uc.separateDebugInfo
                  ? t("Salvar fora do pacote", "Save outside package")
                  : t("Desativado", "Disabled")
              }
            />
          </ForgeCard>

          {/* Card 4 */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Compilação e automação", "Compilation and automation")}
            </h2>

            <ForgeKeyValue
              label="Build / Cook / Stage / Package / Archive"
              value={
                [
                  uc.stepBuild && "Build",
                  uc.stepCook && "Cook",
                  uc.stepStage && "Stage",
                  uc.stepPackage && "Package",
                  uc.stepArchive && "Archive",
                ]
                  .filter(Boolean)
                  .join(" · ") || t("Nenhuma", "None")
              }
            />

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">
                {t("Cook incremental (-iterativecooking)", "Incremental cook (-iterativecooking)")}
              </span>
              <ForgeSwitch
                checked={uc.incrementalCook}
                onChange={(v) => patchUc({ incrementalCook: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">
                {t("Compilação limpa (-Clean)", "Clean build (-Clean)")}
              </span>
              <ForgeSwitch
                checked={uc.clean}
                onChange={(v) => patchUc({ clean: v })}
                onText={t("Ativada", "Enabled")}
                offText={t("Desativada", "Disabled")}
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">
                Zen Storage (-zenstore)
              </span>
              <ForgeSwitch
                checked={uc.zenStore}
                onChange={(v) => patchUc({ zenStore: v })}
              />
            </div>

            <ForgeKeyValue
              label={t("Execução sem UI / UTF-8", "Headless / UTF-8 flags")}
              value={`${uc.unattended ? "-unattended" : ""} ${
                uc.utf8Output ? "-utf8output" : ""
              }`}
            />

            <div className="pt-[2px] flex flex-wrap gap-[8px]">
              <ForgeButton onClick={applySteamPreset}>
                {t("Aplicar preset Steam (Shipping)", "Apply Steam preset (Shipping)")}
              </ForgeButton>
              <ForgeButton onClick={() => onNavigate("advanced")}>
                {t("Parâmetros avançados e comandos", "Advanced parameters and flags")}
              </ForgeButton>
            </div>

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {t(
                "Opções disponíveis dependem da engine e dos SDKs instalados. O UBT compila; o UAT orquestra o pacote.",
                "Available flags depend on installed engine and SDKs. UBT compiles binaries; UAT orchestrates packaging."
              )}
            </p>
          </ForgeCard>
        </div>

        <ConfigVariantsCard
          profile={profile}
          inspection={inspection}
          onChangeProfile={onChangeProfile}
        />

        {uc.skipCookingEditorContent && (
          <ForgeCallout tone="yellow">
            <div className="flex flex-wrap items-center justify-between gap-[8px]">
              <span>
                {isEn ? (
                  <>
                    <strong>-SkipCookingEditorContent</strong> is enabled and may cause Cook failures (<em>NeverCook</em>) when Blueprints, Widgets, or plugins (e.g. Landmass) reference <code>/Engine/Editor*</code> assets.
                  </>
                ) : (
                  <>
                    A flag <strong>-SkipCookingEditorContent</strong> está ativada e pode causar erro de Cook (<em>NeverCook</em>) quando Blueprints, Widgets ou plugins (ex.: Landmass) referenciam recursos de <code>/Engine/Editor*</code>.
                  </>
                )}
              </span>
              <ForgeButton onClick={applySteamPreset}>
                {t("Aplicar preset Steam (corrigir)", "Apply Steam preset (fix)")}
              </ForgeButton>
            </div>
          </ForgeCallout>
        )}

        <ForgeCallout tone="accent">
          {uc.incrementalCook
            ? t(
                "Cook incremental reutiliza intermediários compatíveis para reduzir o tempo das próximas compilações.",
                "Incremental cooking reuses compatible intermediates to speed up subsequent builds."
              )
            : t(
                "Cook limpo completo será usado na geração dos assets caso intermediários antigos sejam descartados.",
                "A full clean cook will process assets from scratch whenever intermediate caches are skipped."
              )}
        </ForgeCallout>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={() => onNavigate("version")}>{t("Voltar", "Back")}</ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("output")}>
          {t("Configurar saída", "Configure output")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

export const MapsPickerView: React.FC<{
  profile: BuildProfile;
  inspection: ProjectInspection | null;
  onChangeProfile: (p: BuildProfile) => void;
  onReinspectProject: () => void;
  onResetToRepo?: () => void;
  onSaveToRepo?: () => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  profile,
  inspection,
  onChangeProfile,
  onReinspectProject,
  onResetToRepo,
  onSaveToRepo,
  onNavigate,
}) => {
  const { t } = useI18n();
  const [search, setSearch] = useState("");
  const [originFilter, setOriginFilter] = useState<"all" | "game" | "plugins">("all");
  const uc = profile.unrealConfig;

  const allMaps = inspection?.maps ?? [];
  const filteredMaps = useMemo(() => {
    return allMaps.filter((m) => {
      if (originFilter === "game" && m.pluginName !== null) return false;
      if (originFilter === "plugins" && m.pluginName === null) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          m.name.toLowerCase().includes(q) ||
          m.packagePath.toLowerCase().includes(q) ||
          (m.pluginName || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allMaps, originFilter, search]);

  const setSelectedMaps = (next: string[], mode: MapSelectionMode = "selected") => {
    onChangeProfile({
      ...profile,
      unrealConfig: {
        ...uc,
        mapSelectionMode: mode,
        selectedMaps: next,
      },
    });
  };

  const toggleMap = (packagePath: string) => {
    const exists = uc.selectedMaps.includes(packagePath);
    const next = exists
      ? uc.selectedMaps.filter((p) => p !== packagePath)
      : [...uc.selectedMaps, packagePath];
    setSelectedMaps(next, "selected");
  };

  const defaultGameMap =
    allMaps.find((m) => m.isDefaultGameMap)?.packagePath ||
    allMaps[0]?.packagePath ||
    t("Nenhum detectado", "None detected");

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "WORKSPACE   /   UNREAL ENGINE   /   SELEÇÃO DE MAPAS",
          "WORKSPACE   /   UNREAL ENGINE   /   MAP SELECTION"
        )}
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
        title={t("Só os mundos que importam.", "Only the maps that matter.")}
        subtitle={t(
          "Selecione os mapas que serão preparados para esta distribuição.",
          "Choose which levels will be cooked and staged in this build."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[16px]"
      >
        <div className="grid grid-cols-1 md:grid-cols-[1fr_280px] gap-[12px]">
          <ForgeFieldLabel label={t("Buscar mapas no projeto", "Search maps in project")}>
            <ForgeSearchField
              value={search}
              onChange={setSearch}
              placeholder={t("Buscar por nome ou caminho…", "Search by name or path…")}
            />
          </ForgeFieldLabel>

          <ForgeFieldLabel label={t("Origem do conteúdo", "Content origin")}>
            <ForgeSelect
              value={originFilter}
              onChange={(e) =>
                setOriginFilter(e.target.value as "all" | "game" | "plugins")
              }
            >
              <option value="all">
                {t("Projeto + plugins habilitados", "Project + enabled plugins")}
              </option>
              <option value="game">{t("Somente /Game", "/Game only")}</option>
              <option value="plugins">{t("Somente Plugins", "Plugins only")}</option>
            </ForgeSelect>
          </ForgeFieldLabel>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-[10px]">
          <div className="flex flex-wrap items-center gap-[8px]">
            <ForgeStatusBadge tone="accent">
              {t(
                `${uc.selectedMaps.length} de ${allMaps.length} mapas selecionados`,
                `${uc.selectedMaps.length} of ${allMaps.length} maps selected`
              )}
            </ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">
              {t("Arquivos .umap", ".umap files")}
            </ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">
              {t("Atualizado a partir do disco", "Synced from disk")}
            </ForgeStatusBadge>
          </div>

          <div className="flex flex-wrap items-center gap-[8px]">
            <ForgeButton
              size="sm"
              onClick={() => setSelectedMaps(allMaps.map((m) => m.packagePath))}
            >
              {t("Selecionar todos", "Select all")}
            </ForgeButton>
            <ForgeButton
              size="sm"
              onClick={() =>
                setSelectedMaps(
                  allMaps.filter((m) => m.pluginName === null).map((m) => m.packagePath)
                )
              }
            >
              {t("Apenas /Game", "/Game only")}
            </ForgeButton>
            <ForgeButton size="sm" onClick={() => setSelectedMaps([], "ini_default")}>
              {t("Usar DefaultEngine.ini", "Use DefaultEngine.ini")}
            </ForgeButton>
            {onResetToRepo && (
              <ForgeButton size="sm" onClick={onResetToRepo}>
                {t("Redefinir padrão do repo", "Reset to repo default")}
              </ForgeButton>
            )}
            {onSaveToRepo && (
              <ForgeButton size="sm" variant="primary" onClick={onSaveToRepo}>
                {t("Salvar mapas no repo", "Save maps to repo")}
              </ForgeButton>
            )}
            <ForgeButton size="sm" onClick={onReinspectProject}>
              {t("Reescanear disco", "Rescan disk")}
            </ForgeButton>
          </div>
        </div>

        <ForgeCard className="px-[16px] py-[6px]">
          <div className="grid grid-cols-[64px_minmax(120px,1fr)_minmax(140px,1.4fr)_minmax(115px,auto)] gap-[12px] py-[10px] border-b border-[var(--divider)] text-[10px] leading-[13px] text-[var(--label-secondary)] uppercase">
            <span>{t("INCLUIR", "INCLUDE")}</span>
            <span>{t("MAPA", "MAP")}</span>
            <span>{t("CAMINHO NO PROJETO", "PROJECT PATH")}</span>
            <span>{t("TIPO", "TYPE")}</span>
          </div>

          <div className="max-h-[300px] overflow-y-auto divide-y divide-[var(--divider)]">
            {filteredMaps.map((m) => {
              const checked = uc.selectedMaps.includes(m.packagePath);
              const kindLabel = m.isDefaultGameMap
                ? t("Inicial (Default)", "Startup (Default)")
                : m.isEditorStartupMap
                ? "Editor Startup"
                : m.pluginName
                ? `Plugin · ${m.pluginName}`
                : m.packagePath.includes("/Developers/")
                ? t("Desenvolvimento", "Development")
                : m.packagePath.includes("/Test")
                ? t("Teste", "Test")
                : "Gameplay";

              return (
                <div
                  key={m.packagePath}
                  onClick={() => toggleMap(m.packagePath)}
                  className="grid grid-cols-[64px_minmax(120px,1fr)_minmax(140px,1.4fr)_minmax(115px,auto)] gap-[12px] items-center py-[11px] text-[12px] cursor-pointer hover:bg-[var(--fill-tertiary)] -mx-[8px] px-[8px] rounded-[6px] transition-colors"
                >
                  <ForgeCheckbox checked={checked} onChange={() => toggleMap(m.packagePath)} />
                  <span className="font-medium text-[var(--label-primary)] truncate">
                    {m.name}
                  </span>
                  <span className="font-mono-code text-[11px] text-[var(--label-secondary)] truncate">
                    {m.packagePath}
                  </span>
                  <span className="text-[var(--profile-ink)] truncate">{kindLabel}</span>
                </div>
              );
            })}

            {filteredMaps.length === 0 && (
              <p className="py-[16px] text-[12px] text-[var(--label-secondary)]">
                {t(
                  "Nenhum arquivo .umap encontrado em Content/ ou Plugins/.",
                  "No .umap files found in Content/ or Plugins/."
                )}
              </p>
            )}
          </div>
        </ForgeCard>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-[12px]">
          <ForgeCard className="flex flex-col gap-[8px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Dependências incluídas", "Included dependencies")}
            </h3>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {t(
                "Assets referenciados pelos mapas são preparados automaticamente pelo cooker. Incluir um mapa não limita o pacote apenas ao arquivo .umap.",
                "Assets referenced by selected maps are automatically cooked. Picking a map keeps all required blueprints, textures, and shaders."
              )}
            </p>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[8px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Mapa de entrada", "Entry map")}
            </h3>
            <ForgeKeyValue label="GameDefaultMap (INI)" value={defaultGameMap} />
            <p className="text-[11px] text-[var(--label-secondary)]">
              {t("Modo atual", "Current mode")}:{" "}
              {uc.mapSelectionMode === "selected"
                ? `-MapsToCook="${uc.selectedMaps.join("+") || "—"}"`
                : uc.mapSelectionMode}
            </p>
          </ForgeCard>
        </div>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={() => onNavigate("unreal")}>{t("Voltar", "Back")}</ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("unreal")}>
          {t(
            `Aplicar ${uc.selectedMaps.length} mapas`,
            `Apply ${uc.selectedMaps.length} maps`
          )}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

export const AdvancedUnrealView: React.FC<{
  profile: BuildProfile;
  engines: EngineInstallation[];
  inspection: ProjectInspection | null;
  gitStatus: GitRepoStatus | null;
  uatPreviewCmd: string;
  secretsStatus: ProfileSecretsStatus;
  onChangeProfile: (p: BuildProfile) => void;
  onUpdatePakSignPassword: (pwd: string) => void;
  onPickKeyFile: (field: "signPakKeyFile" | "packageEncryptionKeyFile") => void;
  onResetDefaults: () => void;
  onSaveAndBack: () => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  profile,
  engines,
  inspection,
  uatPreviewCmd,
  secretsStatus,
  onChangeProfile,
  onUpdatePakSignPassword,
  onPickKeyFile,
  onResetDefaults,
  onSaveAndBack,
  onNavigate,
}) => {
  const { t, isEn } = useI18n();
  const [search, setSearch] = useState("");
  const [pakPassInput, setPakPassInput] = useState("");
  const uc = profile.unrealConfig;
  const activeEngine = resolveEngineForProfile(
    profile,
    engines,
    inspection?.engineAssociation || ""
  );

  const patchUc = (partial: Partial<BuildProfile["unrealConfig"]>) => {
    onChangeProfile({
      ...profile,
      unrealConfig: { ...uc, ...partial },
    });
  };

  const applySteamPreset = () => {
    onChangeProfile({
      ...profile,
      unrealConfig: buildSteamRecommendedUnrealConfig(uc, {
        forceShipping: true,
      }),
      steamConfig: {
        ...profile.steamConfig,
        removeSteamAppIdTxt: true,
      },
    });
  };

  const toggles: { key: keyof BuildProfile["unrealConfig"]; label: string; flag: string }[] = [
    { key: "stepBuild", label: t("Etapa -build (Compilar binários)", "Stage -build (Compile binaries)"), flag: "-build" },
    { key: "stepCook", label: t("Etapa -cook (Cozinhar assets)", "Stage -cook (Cook content)"), flag: "-cook" },
    { key: "stepStage", label: t("Etapa -stage (Preparar staging)", "Stage -stage (Stage files)"), flag: "-stage" },
    { key: "stepPackage", label: t("Etapa -package (Empacotar)", "Stage -package (Package build)"), flag: "-package" },
    { key: "stepArchive", label: t("Etapa -archive (Exportar saída)", "Stage -archive (Archive output)"), flag: "-archive" },
    { key: "fastCook", label: "Fast Cook (-fastcook)", flag: "-fastcook" },
    { key: "iterativeDeploy", label: t("Deploy iterativo (-iterativedeploy)", "Iterative deploy (-iterativedeploy)"), flag: "-iterativedeploy" },
    { key: "noCleanStage", label: t("Preservar Staging (-NoCleanStage)", "Preserve Staging (-NoCleanStage)"), flag: "-NoCleanStage" },
    { key: "makeBinaryConfig", label: t("Config binária (-MakeBinaryConfig)", "Binary config (-MakeBinaryConfig)"), flag: "-MakeBinaryConfig" },
    { key: "noBootstrapExe", label: t("Sem Bootstrap Exe (-NoBootstrapExe)", "No Bootstrap Exe (-NoBootstrapExe)"), flag: "-NoBootstrapExe" },
    { key: "crashReporter", label: t("Incluir Crash Reporter (-CrashReporter)", "Include Crash Reporter (-CrashReporter)"), flag: "-CrashReporter" },
    { key: "separateDebugInfo", label: t("Separar DebugInfo (-separatedebuginfo)", "Separate DebugInfo (-separatedebuginfo)"), flag: "-separatedebuginfo" },
    { key: "mapFile", label: t("Gerar .map File (-mapfile)", "Generate .map File (-mapfile)"), flag: "-mapfile" },
    { key: "skipCookingEditorContent", label: t("Pular Editor Content (-SkipCookingEditorContent)", "Skip Editor Content (-SkipCookingEditorContent)"), flag: "-SkipCookingEditorContent" },
    { key: "ignoreCookErrors", label: t("Ignorar erros de Cook (-IgnoreCookErrors)", "Ignore Cook Errors (-IgnoreCookErrors)"), flag: "-IgnoreCookErrors" },
    { key: "ignoreLightMapErrors", label: t("Ignorar erros de Lightmap (-IgnoreLightMapErrors)", "Ignore Lightmap Errors (-IgnoreLightMapErrors)"), flag: "-IgnoreLightMapErrors" },
    { key: "cookPartialGc", label: "Cook Partial GC (-CookPartialGC)", flag: "-CookPartialGC" },
    { key: "noxge", label: t("Desabilitar IncrediBuild (-noxge)", "Disable IncrediBuild (-noxge)"), flag: "-noxge" },
    { key: "unattended", label: t("Modo não assistido (-unattended)", "Unattended mode (-unattended)"), flag: "-unattended" },
    { key: "utf8Output", label: t("Logs UTF-8 (-utf8output)", "UTF-8 output logs (-utf8output)"), flag: "-utf8output" },
  ];

  const filteredToggles = useMemo(() => {
    if (!search.trim()) return toggles;
    const q = search.toLowerCase();
    return toggles.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.flag.toLowerCase().includes(q)
    );
  }, [search, toggles]);

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "WORKSPACE   /   AUTOMAÇÃO AVANÇADA",
          "WORKSPACE   /   ADVANCED AUTOMATION"
        )}
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
        title={t(
          "O controle que seu projeto precisa.",
          "The precision control your project needs."
        )}
        subtitle={t(
          "Todas as flags do Unreal Automation Tool e UnrealBuildTool com prévia antes de executar.",
          "Full Unreal Automation Tool and UnrealBuildTool flags with live command preview."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[16px]"
      >
        <div className="grid grid-cols-1 md:grid-cols-[1fr_280px] gap-[12px]">
          <ForgeFieldLabel label={t("Consultar opções da engine", "Filter engine flags")}>
            <ForgeSearchField
              value={search}
              onChange={setSearch}
              placeholder={t("Buscar opção, flag UAT ou descrição…", "Search flag, UAT option, or label…")}
            />
          </ForgeFieldLabel>

          <ForgeFieldLabel label={t("Escopo", "Scope")}>
            <ForgeTextField
              readOnly
              value={`${profile.name} · UE ${activeEngine?.version || "auto"}`}
            />
          </ForgeFieldLabel>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
          {/* Toggles card */}
          <ForgeCard className="flex flex-col gap-[10px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Etapas e flags UAT / Cooker", "UAT / Cooker stages and flags")}
            </h2>

            <div className="max-h-[300px] overflow-y-auto flex flex-col gap-[8px] pr-[4px]">
              {filteredToggles.map((item) => (
                <ForgeCheckbox
                  key={item.key}
                  checked={Boolean(uc[item.key])}
                  onChange={(v) => patchUc({ [item.key]: v })}
                  label={item.label}
                />
              ))}
            </div>
          </ForgeCard>

          {/* Args & Crypto card */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Argumentos adicionais e segurança", "Additional arguments and security")}
            </h2>

            <ForgeFieldLabel label="Preset i18n (-i18npreset)">
              <ForgeSelect
                value={uc.i18nPreset}
                onChange={(e) => patchUc({ i18nPreset: e.target.value })}
              >
                <option value="">{t("Padrão do projeto", "Project default")}</option>
                <option value="English">English</option>
                <option value="All">All</option>
                <option value="EFIGS">EFIGS</option>
                <option value="EFIS">EFIS</option>
              </ForgeSelect>
            </ForgeFieldLabel>

            <ForgeFieldLabel label={t("Argumentos UBT (-UbtArgs)", "UBT arguments (-UbtArgs)")}>
              <ForgeTextField
                value={uc.ubtArgs}
                onChange={(e) => patchUc({ ubtArgs: e.target.value })}
                placeholder={t("Ex: -MaxParallelActions=8", "e.g. -MaxParallelActions=8")}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label={t("Opções UAT / Build (-AdditionalBuildOptions)", "UAT / Build options (-AdditionalBuildOptions)")}>
              <ForgeTextField
                value={uc.additionalBuildOptions}
                onChange={(e) => patchUc({ additionalBuildOptions: e.target.value })}
                placeholder={t("Opções extras de Build", "Extra build flags")}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label={t("Opções do Cooker (-AdditionalCookerOptions)", "Cooker options (-AdditionalCookerOptions)")}>
              <ForgeTextField
                value={uc.additionalCookerOptions}
                onChange={(e) => patchUc({ additionalCookerOptions: e.target.value })}
                placeholder={t("Ex: -CookSinglePackage", "e.g. -CookSinglePackage")}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label={t("Linha de comando do executável (-cmdline)", "Executable command line (-cmdline)")}>
              <ForgeTextField
                value={uc.cmdline}
                onChange={(e) => patchUc({ cmdline: e.target.value })}
                placeholder={t("Ex: -Messaging", "e.g. -Messaging")}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label={t("Chave de assinatura .pak (-signpak)", ".pak signing key (-signpak)")}>
              <ForgeTextField
                value={uc.signPakKeyFile}
                onChange={(e) => patchUc({ signPakKeyFile: e.target.value })}
                placeholder={t("Caminho para CryptoKeys.json", "Path to CryptoKeys.json")}
                actionLabel={t("Procurar…", "Browse…")}
                onAction={() => onPickKeyFile("signPakKeyFile")}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label={t(
                "Senha da chave (armazenada apenas localmente no DPAPI)",
                "Key password (stored locally in DPAPI vault only)"
              )}
              hint={
                secretsStatus.hasPakSignPassword
                  ? t(
                      "Senha salva com segurança no cofre DPAPI.",
                      "Password securely saved in DPAPI vault."
                    )
                  : t(
                      "Opcional — omitida em logs e exportações JSON.",
                      "Optional — omitted from logs and JSON exports."
                    )
              }
            >
              <ForgeTextField
                type="password"
                value={pakPassInput}
                onChange={(e) => setPakPassInput(e.target.value)}
                placeholder={
                  secretsStatus.hasPakSignPassword
                    ? t("•••••••• (configurada)", "•••••••• (configured)")
                    : t("Inserir senha…", "Enter password…")
                }
                actionLabel={t("Salvar", "Save")}
                actionDisabled={!pakPassInput.trim()}
                onAction={() => {
                  onUpdatePakSignPassword(pakPassInput);
                  setPakPassInput("");
                }}
              />
            </ForgeFieldLabel>
          </ForgeCard>
        </div>

        {/* Live command preview */}
        <ForgeCard className="flex flex-col gap-[8px]">
          <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
            {t("Prévia para inspeção · comando gerado", "Command preview · generated RunUAT command")}
          </h3>
          <pre className="rounded-[8px] bg-[var(--surface-code)] border border-[var(--divider)] p-[14px] font-mono-code text-[11px] leading-[16px] text-[var(--profile-ink)] whitespace-pre-wrap break-all max-h-[160px] overflow-y-auto">
            {uatPreviewCmd ||
              t(
                "Selecione um projeto e uma engine para visualizar o comando RunUAT.bat.",
                "Select a project and engine to preview the generated RunUAT.bat command."
              )}
          </pre>
          <p className="text-[12px] text-[var(--label-secondary)]">
            {t(
              "A sintaxe final é gerada para a engine instalada. Senhas e tokens nunca aparecem nesta prévia.",
              "Final syntax adapts to your installed engine version. Passwords and tokens are never shown here."
            )}
          </p>
        </ForgeCard>

        {uc.skipCookingEditorContent && (
          <ForgeCallout tone="yellow">
            <div className="flex flex-wrap items-center justify-between gap-[8px]">
              <span>
                {isEn ? (
                  <>
                    <strong>-SkipCookingEditorContent</strong> is enabled and may cause Cook failures (<em>NeverCook</em>) when Blueprints, Widgets, or plugins (e.g. Landmass) reference <code>/Engine/Editor*</code> assets.
                  </>
                ) : (
                  <>
                    A flag <strong>-SkipCookingEditorContent</strong> está ativada e pode causar erro de Cook (<em>NeverCook</em>) quando Blueprints, Widgets ou plugins (ex.: Landmass) referenciam recursos de <code>/Engine/Editor*</code>.
                  </>
                )}
              </span>
              <ForgeButton onClick={applySteamPreset}>
                {t("Aplicar preset Steam (corrigir)", "Apply Steam preset (fix)")}
              </ForgeButton>
            </div>
          </ForgeCallout>
        )}

        <AutomationSettingsCard profile={profile} onChangeProfile={onChangeProfile} />

        <ForgeCallout tone="accent">
          {t(
            "Alterações avançadas afetam apenas este perfil. Restaurar padrões não altera o projeto original nem apaga artefatos.",
            "Advanced tweaks apply only to this profile. Resetting defaults never touches your project source or deletes artifacts."
          )}
        </ForgeCallout>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={onResetDefaults}>
          {t("Restaurar padrões", "Reset defaults")}
        </ForgeButton>
        <ForgeButton onClick={applySteamPreset}>
          {t("Preset Steam (Shipping)", "Steam preset (Shipping)")}
        </ForgeButton>
        <ForgeButton onClick={() => onNavigate("unreal")}>
          {t("Voltar ao Unreal", "Back to Unreal")}
        </ForgeButton>
        <ForgeButton variant="primary" onClick={onSaveAndBack}>
          {t("Salvar opções", "Save options")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};
