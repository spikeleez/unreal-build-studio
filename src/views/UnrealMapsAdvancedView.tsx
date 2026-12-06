import React, { useMemo, useState } from "react";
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

export const UnrealView: React.FC<{
  profile: BuildProfile;
  engines: EngineInstallation[];
  inspection: ProjectInspection | null;
  onChangeProfile: (p: BuildProfile) => void;
  onNavigate: (s: ScreenId) => void;
}> = ({ profile, engines, inspection, onChangeProfile, onNavigate }) => {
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
      return `Atenção: o projeto pede Unreal ${assoc}, mas você selecionou ${activeEngine.version}. Compilar em versão inferior pode falhar ou corromper assets.`;
    }
    return null;
  }, [inspection?.engineAssociation, activeEngine]);

  const gameTargets =
    inspection?.targets.filter((t) => t.targetType === "Game" || t.targetType === "Client") ??
    [];
  const serverTargets =
    inspection?.targets.filter((t) => t.targetType === "Server") ?? [];

  const cookPrepLabel =
    uc.stepBuild && uc.stepCook && uc.stepStage && uc.stepPackage && uc.stepArchive
      ? "full"
      : !uc.stepCook
      ? "nocook"
      : "custom";

  const mapsSummary =
    uc.mapSelectionMode === "cook_all"
      ? "Todo o conteúdo do projeto (cook all)"
      : uc.mapSelectionMode === "ini_default"
      ? "Usar padrão de DefaultEngine.ini"
      : uc.selectedMaps.length > 0
      ? `${uc.selectedMaps.length} ${
          uc.selectedMaps.length === 1 ? "mapa selecionado" : "mapas selecionados"
        }`
      : "Nenhum mapa selecionado (usará padrão do INI)";

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb="WORKSPACE   /   UNREAL ENGINE"
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title="Do projeto ao pacote."
        subtitle="Configure o BuildCookRun sem abrir o editor ou o terminal."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
          {/* Card 1: Engine e projeto */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Engine e projeto
            </h2>

            <ForgeFieldLabel
              label="Engine selecionada"
              hint={
                activeEngine
                  ? `${activeEngine.installDir} · ${
                      inspection?.projectName || "Projeto"
                    }.uproject associado à ${inspection?.engineAssociation || "—"}`
                  : "Nenhuma Unreal Engine encontrada localmente."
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
                  Automática por .uproject ({activeEngine ? `UE ${activeEngine.version}` : "auto"})
                </option>
                {engines.map((eng) => (
                  <option key={eng.installDir} value={eng.id}>
                    {eng.name} · {eng.source === "custom" ? "Manual" : "Local"} ({eng.installDir})
                  </option>
                ))}
              </ForgeSelect>
            </ForgeFieldLabel>

            {versionWarning && (
              <ForgeCallout tone="yellow">{versionWarning}</ForgeCallout>
            )}

            <div className="grid grid-cols-2 gap-[12px]">
              <ForgeFieldLabel label="Plataforma">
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

              <ForgeFieldLabel label="Configuração">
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
                    {gameTargets.map((t) => (
                      <option key={t.name} value={t.name}>
                        {t.name} ({t.targetType})
                      </option>
                    ))}
                  </ForgeSelect>
                ) : (
                  <ForgeTextField
                    value={uc.targetName}
                    onChange={(e) => patchUc({ targetName: e.target.value })}
                    placeholder={inspection?.projectName || "Padrão do projeto"}
                  />
                )}
              </ForgeFieldLabel>

              <ForgeFieldLabel label="Distribuição final">
                <ForgeSelect
                  value={uc.distribution ? "dist" : "std"}
                  onChange={(e) => patchUc({ distribution: e.target.value === "dist" })}
                >
                  <option value="std">Padrão (-nodebug / staging)</option>
                  <option value="dist">Publicação (-distribution)</option>
                </ForgeSelect>
              </ForgeFieldLabel>
            </div>

            <div className="flex items-center justify-between pt-[4px] border-t border-[var(--divider)]">
              <span className="text-[12px] text-[var(--label-secondary)]">
                Compilar Dedicated Server junto
              </span>
              <ForgeSwitch
                checked={uc.buildServerAlso}
                onChange={(v) => patchUc({ buildServerAlso: v })}
                onText="Sim"
                offText="Não"
              />
            </div>

            {uc.buildServerAlso && (
              <div className="grid grid-cols-3 gap-[8px] pt-[4px]">
                <ForgeFieldLabel label="Plataforma Server">
                  <ForgeSelect
                    value={uc.serverPlatform}
                    onChange={(e) => patchUc({ serverPlatform: e.target.value })}
                  >
                    <option value="Linux">Linux</option>
                    <option value="Win64">Win64</option>
                  </ForgeSelect>
                </ForgeFieldLabel>
                <ForgeFieldLabel label="Config Server">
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
                <ForgeFieldLabel label="Target Server">
                  {serverTargets.length > 0 ? (
                    <ForgeSelect
                      value={uc.serverTargetName || serverTargets[0].name}
                      onChange={(e) => patchUc({ serverTargetName: e.target.value })}
                    >
                      {serverTargets.map((t) => (
                        <option key={t.name} value={t.name}>
                          {t.name}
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

          {/* Card 2: Conteúdo e cook */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Conteúdo e cook
            </h2>

            <ForgeFieldLabel label="Modo de preparação">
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
                <option value="full">By the Book · Build + Cook + Stage + Archive</option>
                <option value="nocook">Sem Cook (reutilizar conteúdo pronto)</option>
                <option value="custom">Etapas personalizadas (Parâmetros avançados)</option>
              </ForgeSelect>
            </ForgeFieldLabel>

            <ForgeFieldLabel label="Mapas incluídos">
              <ForgeTextField value={mapsSummary} readOnly />
            </ForgeFieldLabel>

            <div className="flex items-center gap-[10px]">
              <ForgeButton onClick={() => onNavigate("maps")}>
                Escolher mapas ({inspection?.maps.length ?? 0} disponíveis)
              </ForgeButton>
            </div>

            <div className="flex flex-col gap-[7px] py-[2px]">
              <ForgeRadio
                selected={uc.mapSelectionMode === "selected"}
                onSelect={() => patchUc({ mapSelectionMode: "selected" })}
                label="Apenas mapas selecionados (-MapsToCook)"
              />
              <ForgeRadio
                selected={uc.mapSelectionMode === "maps_only"}
                onSelect={() => patchUc({ mapSelectionMode: "maps_only" })}
                label="Mapas selecionados sem assets extras (-MapsOnly)"
              />
              <ForgeRadio
                selected={uc.mapSelectionMode === "cook_all"}
                onSelect={() => patchUc({ mapSelectionMode: "cook_all" })}
                label="Todo o conteúdo do projeto (-CookAll)"
              />
              <ForgeRadio
                selected={uc.mapSelectionMode === "ini_default"}
                onSelect={() => patchUc({ mapSelectionMode: "ini_default" })}
                label="Seguir lista padrão do DefaultEngine.ini"
              />
            </div>

            <ForgeFieldLabel label="Culturas / localização (-cookcultures)">
              <ForgeTextField
                value={uc.culturesToCook}
                onChange={(e) => patchUc({ culturesToCook: e.target.value })}
                placeholder="Ex: pt-BR+en (vazio = padrão do projeto)"
              />
            </ForgeFieldLabel>
          </ForgeCard>

          {/* Card 3: Empacotamento */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Empacotamento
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
                Compressão de pacotes (-compressed)
              </span>
              <ForgeSwitch
                checked={uc.compressed}
                onChange={(v) => patchUc({ compressed: v })}
                onText="Ativada"
                offText="Desativada"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">
                Pré-requisitos (-prereqs)
              </span>
              <ForgeSwitch
                checked={uc.prereqs}
                onChange={(v) => patchUc({ prereqs: v })}
                onText="Incluir"
                offText="Omitir"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">
                Remover símbolos de debug (-nodebuginfo)
              </span>
              <ForgeSwitch
                checked={uc.noDebugInfo}
                onChange={(v) => patchUc({ noDebugInfo: v })}
              />
            </div>

            <ForgeKeyValue
              label="Separar símbolos PDB (-separatedebuginfo)"
              value={uc.separateDebugInfo ? "Salvar fora do pacote" : "Desativado"}
            />
          </ForgeCard>

          {/* Card 4: Compilação e automação */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Compilação e automação
            </h2>

            <ForgeKeyValue
              label="Build / Cook / Stage / Package / Archive"
              value={[
                uc.stepBuild && "Build",
                uc.stepCook && "Cook",
                uc.stepStage && "Stage",
                uc.stepPackage && "Package",
                uc.stepArchive && "Archive",
              ]
                .filter(Boolean)
                .join(" · ") || "Nenhuma"}
            />

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">
                Cook incremental (-iterativecooking)
              </span>
              <ForgeSwitch
                checked={uc.incrementalCook}
                onChange={(v) => patchUc({ incrementalCook: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--label-secondary)]">
                Compilação limpa (-Clean)
              </span>
              <ForgeSwitch
                checked={uc.clean}
                onChange={(v) => patchUc({ clean: v })}
                onText="Ativada"
                offText="Desativada"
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
              label="Execução sem UI / UTF-8"
              value={`${uc.unattended ? "-unattended" : ""} ${
                uc.utf8Output ? "-utf8output" : ""
              }`}
            />

            <div className="pt-[2px] flex flex-wrap gap-[8px]">
              <ForgeButton onClick={applySteamPreset}>
                Aplicar preset Steam (Shipping)
              </ForgeButton>
              <ForgeButton onClick={() => onNavigate("advanced")}>
                Parâmetros avançados e comandos
              </ForgeButton>
            </div>

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              Opções disponíveis dependem da engine e dos SDKs instalados. O UBT
              compila; o UAT orquestra o pacote.
            </p>
          </ForgeCard>
        </div>

        {uc.skipCookingEditorContent && (
          <ForgeCallout tone="yellow">
            <div className="flex flex-wrap items-center justify-between gap-[8px]">
              <span>
                A flag <strong>-SkipCookingEditorContent</strong> está ativada e pode
                causar erro de Cook (<em>NeverCook</em>) quando Blueprints, Widgets ou
                plugins (ex.: Landmass) referenciam recursos de{" "}
                <code>/Engine/Editor*</code>.
              </span>
              <ForgeButton onClick={applySteamPreset}>
                Aplicar preset Steam (corrigir)
              </ForgeButton>
            </div>
          </ForgeCallout>
        )}

        <ForgeCallout tone="accent">
          {uc.incrementalCook
            ? "Cook incremental reutiliza intermediários compatíveis para reduzir o tempo das próximas compilações."
            : "Cook limpo completo será usado na geração dos assets caso intermediários antigos sejam descartados."}
        </ForgeCallout>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton onClick={() => onNavigate("version")}>Voltar</ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("output")}>
          Configurar saída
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
  onNavigate: (s: ScreenId) => void;
}> = ({
  profile,
  inspection,
  onChangeProfile,
  onReinspectProject,
  onNavigate,
}) => {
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
    "Nenhum detectado";

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb="WORKSPACE   /   UNREAL ENGINE   /   SELEÇÃO DE MAPAS"
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title="Só os mundos que importam."
        subtitle="Selecione os mapas que serão preparados para esta distribuição."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_280px] gap-[12px]">
          <ForgeFieldLabel label="Buscar mapas no projeto">
            <ForgeSearchField
              value={search}
              onChange={setSearch}
              placeholder="Buscar por nome ou caminho…"
            />
          </ForgeFieldLabel>

          <ForgeFieldLabel label="Origem do conteúdo">
            <ForgeSelect
              value={originFilter}
              onChange={(e) =>
                setOriginFilter(e.target.value as "all" | "game" | "plugins")
              }
            >
              <option value="all">Projeto + plugins habilitados</option>
              <option value="game">Somente /Game</option>
              <option value="plugins">Somente Plugins</option>
            </ForgeSelect>
          </ForgeFieldLabel>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-[10px]">
          <div className="flex flex-wrap items-center gap-[8px]">
            <ForgeStatusBadge tone="accent">
              {uc.selectedMaps.length} de {allMaps.length} mapas selecionados
            </ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">Arquivos .umap</ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">
              Atualizado a partir do disco
            </ForgeStatusBadge>
          </div>

          <div className="flex flex-wrap items-center gap-[8px]">
            <ForgeButton
              size="sm"
              onClick={() => setSelectedMaps(allMaps.map((m) => m.packagePath))}
            >
              Selecionar todos
            </ForgeButton>
            <ForgeButton
              size="sm"
              onClick={() =>
                setSelectedMaps(
                  allMaps.filter((m) => m.pluginName === null).map((m) => m.packagePath)
                )
              }
            >
              Apenas /Game
            </ForgeButton>
            <ForgeButton size="sm" onClick={() => setSelectedMaps([], "ini_default")}>
              Usar DefaultEngine.ini
            </ForgeButton>
            <ForgeButton size="sm" onClick={onReinspectProject}>
              Reescanear disco
            </ForgeButton>
          </div>
        </div>

        <ForgeCard className="px-[16px] py-[6px]">
          <div className="grid grid-cols-[80px_180px_1fr_160px] gap-[12px] py-[10px] border-b border-[var(--divider)] text-[10px] leading-[13px] text-[var(--label-secondary)] uppercase">
            <span>INCLUIR</span>
            <span>MAPA</span>
            <span>CAMINHO NO PROJETO</span>
            <span>TIPO</span>
          </div>

          <div className="max-h-[300px] overflow-y-auto divide-y divide-[var(--divider)]">
            {filteredMaps.map((m) => {
              const checked = uc.selectedMaps.includes(m.packagePath);
              const kindLabel = m.isDefaultGameMap
                ? "Inicial (Default)"
                : m.isEditorStartupMap
                ? "Editor Startup"
                : m.pluginName
                ? `Plugin · ${m.pluginName}`
                : m.packagePath.includes("/Developers/")
                ? "Desenvolvimento"
                : m.packagePath.includes("/Test")
                ? "Teste"
                : "Gameplay";

              return (
                <div
                  key={m.packagePath}
                  onClick={() => toggleMap(m.packagePath)}
                  className="grid grid-cols-[80px_180px_1fr_160px] gap-[12px] items-center py-[11px] text-[12px] cursor-pointer hover:bg-[var(--fill-tertiary)] -mx-[8px] px-[8px] rounded-[6px] transition-colors"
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
                Nenhum arquivo .umap encontrado em Content/ ou Plugins/.
              </p>
            )}
          </div>
        </ForgeCard>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-[12px]">
          <ForgeCard className="flex flex-col gap-[8px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Dependências incluídas
            </h3>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              Assets referenciados pelos mapas são preparados automaticamente pelo
              cooker. Incluir um mapa não limita o pacote apenas ao arquivo .umap.
            </p>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[8px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Mapa de entrada
            </h3>
            <ForgeKeyValue label="GameDefaultMap (INI)" value={defaultGameMap} />
            <p className="text-[11px] text-[var(--label-secondary)]">
              Modo atual:{" "}
              {uc.mapSelectionMode === "selected"
                ? `-MapsToCook="${uc.selectedMaps.join("+") || "—"}"`
                : uc.mapSelectionMode}
            </p>
          </ForgeCard>
        </div>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton onClick={() => onNavigate("unreal")}>Voltar</ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("unreal")}>
          Aplicar {uc.selectedMaps.length} mapas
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
    { key: "stepBuild", label: "Etapa -build (Compilar binários)", flag: "-build" },
    { key: "stepCook", label: "Etapa -cook (Cozinhar assets)", flag: "-cook" },
    { key: "stepStage", label: "Etapa -stage (Preparar staging)", flag: "-stage" },
    { key: "stepPackage", label: "Etapa -package (Empacotar)", flag: "-package" },
    { key: "stepArchive", label: "Etapa -archive (Exportar saída)", flag: "-archive" },
    { key: "fastCook", label: "Fast Cook (-fastcook)", flag: "-fastcook" },
    { key: "iterativeDeploy", label: "Deploy iterativo (-iterativedeploy)", flag: "-iterativedeploy" },
    { key: "noCleanStage", label: "Preservar Staging (-NoCleanStage)", flag: "-NoCleanStage" },
    { key: "makeBinaryConfig", label: "Config binária (-MakeBinaryConfig)", flag: "-MakeBinaryConfig" },
    { key: "noBootstrapExe", label: "Sem Bootstrap Exe (-NoBootstrapExe)", flag: "-NoBootstrapExe" },
    { key: "crashReporter", label: "Incluir Crash Reporter (-CrashReporter)", flag: "-CrashReporter" },
    { key: "separateDebugInfo", label: "Separar DebugInfo (-separatedebuginfo)", flag: "-separatedebuginfo" },
    { key: "mapFile", label: "Gerar .map File (-mapfile)", flag: "-mapfile" },
    { key: "skipCookingEditorContent", label: "Pular Editor Content (-SkipCookingEditorContent)", flag: "-SkipCookingEditorContent" },
    { key: "ignoreCookErrors", label: "Ignorar erros de Cook (-IgnoreCookErrors)", flag: "-IgnoreCookErrors" },
    { key: "ignoreLightMapErrors", label: "Ignorar erros de Lightmap (-IgnoreLightMapErrors)", flag: "-IgnoreLightMapErrors" },
    { key: "cookPartialGc", label: "Cook Partial GC (-CookPartialGC)", flag: "-CookPartialGC" },
    { key: "noxge", label: "Desabilitar IncrediBuild (-noxge)", flag: "-noxge" },
    { key: "unattended", label: "Modo não assistido (-unattended)", flag: "-unattended" },
    { key: "utf8Output", label: "Logs UTF-8 (-utf8output)", flag: "-utf8output" },
  ];

  const filteredToggles = useMemo(() => {
    if (!search.trim()) return toggles;
    const q = search.toLowerCase();
    return toggles.filter(
      (t) => t.label.toLowerCase().includes(q) || t.flag.toLowerCase().includes(q)
    );
  }, [search]);

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb="WORKSPACE   /   AUTOMAÇÃO AVANÇADA"
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title="O controle que seu projeto precisa."
        subtitle="Todas as flags do Unreal Automation Tool e UnrealBuildTool com prévia antes de executar."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_280px] gap-[12px]">
          <ForgeFieldLabel label="Consultar opções da engine">
            <ForgeSearchField
              value={search}
              onChange={setSearch}
              placeholder="Buscar opção, flag UAT ou descrição…"
            />
          </ForgeFieldLabel>

          <ForgeFieldLabel label="Escopo">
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
              Etapas e flags UAT / Cooker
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
              Argumentos adicionais e segurança
            </h2>

            <ForgeFieldLabel label="Preset i18n (-i18npreset)">
              <ForgeSelect
                value={uc.i18nPreset}
                onChange={(e) => patchUc({ i18nPreset: e.target.value })}
              >
                <option value="">Padrão do projeto</option>
                <option value="English">English</option>
                <option value="All">All</option>
                <option value="EFIGS">EFIGS</option>
                <option value="EFIS">EFIS</option>
              </ForgeSelect>
            </ForgeFieldLabel>

            <ForgeFieldLabel label="Argumentos UBT (-UbtArgs)">
              <ForgeTextField
                value={uc.ubtArgs}
                onChange={(e) => patchUc({ ubtArgs: e.target.value })}
                placeholder="Ex: -MaxParallelActions=8"
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label="Opções UAT / Build (-AdditionalBuildOptions)">
              <ForgeTextField
                value={uc.additionalBuildOptions}
                onChange={(e) => patchUc({ additionalBuildOptions: e.target.value })}
                placeholder="Opções extras de Build"
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label="Opções do Cooker (-AdditionalCookerOptions)">
              <ForgeTextField
                value={uc.additionalCookerOptions}
                onChange={(e) => patchUc({ additionalCookerOptions: e.target.value })}
                placeholder="Ex: -CookSinglePackage"
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label="Linha de comando do executável (-cmdline)">
              <ForgeTextField
                value={uc.cmdline}
                onChange={(e) => patchUc({ cmdline: e.target.value })}
                placeholder="Ex: -Messaging"
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label="Chave de assinatura .pak (-signpak)">
              <ForgeTextField
                value={uc.signPakKeyFile}
                onChange={(e) => patchUc({ signPakKeyFile: e.target.value })}
                placeholder="Caminho para CryptoKeys.json"
                actionLabel="Procurar…"
                onAction={() => onPickKeyFile("signPakKeyFile")}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label="Senha da chave (armazenada apenas localmente no DPAPI)"
              hint={
                secretsStatus.hasPakSignPassword
                  ? "Senha salva com segurança no cofre DPAPI."
                  : "Opcional — omitida em logs e exportações JSON."
              }
            >
              <ForgeTextField
                type="password"
                value={pakPassInput}
                onChange={(e) => setPakPassInput(e.target.value)}
                placeholder={
                  secretsStatus.hasPakSignPassword ? "•••••••• (configurada)" : "Inserir senha…"
                }
                actionLabel="Salvar"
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
            Prévia para inspeção · comando gerado
          </h3>
          <pre className="rounded-[8px] bg-[var(--surface-code)] border border-[var(--divider)] p-[14px] font-mono-code text-[11px] leading-[16px] text-[var(--profile-ink)] whitespace-pre-wrap break-all max-h-[160px] overflow-y-auto">
            {uatPreviewCmd || "Selecione um projeto e uma engine para visualizar o comando RunUAT.bat."}
          </pre>
          <p className="text-[12px] text-[var(--label-secondary)]">
            A sintaxe final é gerada para a engine instalada. Senhas e tokens nunca aparecem nesta prévia.
          </p>
        </ForgeCard>

        {uc.skipCookingEditorContent && (
          <ForgeCallout tone="yellow">
            <div className="flex flex-wrap items-center justify-between gap-[8px]">
              <span>
                A flag <strong>-SkipCookingEditorContent</strong> está ativada e pode
                causar erro de Cook (<em>NeverCook</em>) quando Blueprints, Widgets ou
                plugins (ex.: Landmass) referenciam recursos de{" "}
                <code>/Engine/Editor*</code>.
              </span>
              <ForgeButton onClick={applySteamPreset}>
                Aplicar preset Steam (corrigir)
              </ForgeButton>
            </div>
          </ForgeCallout>
        )}

        <ForgeCallout tone="accent">
          Alterações avançadas afetam apenas este perfil. Restaurar padrões não altera o projeto original nem apaga artefatos.
        </ForgeCallout>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton onClick={onResetDefaults}>Restaurar padrões</ForgeButton>
        <ForgeButton onClick={applySteamPreset}>Preset Steam (Shipping)</ForgeButton>
        <ForgeButton onClick={() => onNavigate("unreal")}>Voltar ao Unreal</ForgeButton>
        <ForgeButton variant="primary" onClick={onSaveAndBack}>
          Salvar opções
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};
