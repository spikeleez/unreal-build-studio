import React, { useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useI18n } from "../../i18n";
import type { DiscoveredMap, MapSelectionMode, UnrealBuildConfig } from "../../types/models";
import { ForgeSegmentedControl, type ForgeSegmentedOption } from "../ForgeSegmentedControl";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeButton, ForgeCheckbox, ForgeSearchField } from "../ForgeUI";
import { SurfaceSection } from "../surface/ForgeSurface";

export interface MapSelectionSectionProps {
  config: UnrealBuildConfig;
  maps: DiscoveredMap[];
  onPatch: (partial: Partial<UnrealBuildConfig>) => void;
  onRescan: () => void;
}

function matchesSearch(map: DiscoveredMap, query: string): boolean {
  return [map.name, map.packagePath, map.pluginName ?? ""].some((text) =>
    text.toLowerCase().includes(query)
  );
}

export const MapSelectionSection: React.FC<MapSelectionSectionProps> = ({
  config,
  maps,
  onPatch,
  onRescan,
}) => {
  const { t } = useI18n();
  const [search, setSearch] = useState("");
  const { mapSelectionMode: mode, selectedMaps } = config;

  const visibleMaps = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? maps.filter((map) => matchesSearch(map, query)) : maps;
  }, [maps, search]);

  const modes: readonly ForgeSegmentedOption<MapSelectionMode>[] = [
    { id: "ini_default", label: t("Do projeto", "From project") },
    { id: "selected", label: t("Escolher", "Choose") },
    { id: "cook_all", label: t("Tudo", "Everything") },
    { id: "maps_only", label: t("Só os mapas", "Maps only") },
  ];
  const modeHints: Record<MapSelectionMode, string> = {
    ini_default: t(
      "Usa a lista de mapas dos .ini do projeto.",
      "Uses the map list of the project .ini files."
    ),
    selected: t(
      `${selectedMaps.length} de ${maps.length} mapas. O que eles usam entra junto.`,
      `${selectedMaps.length} of ${maps.length} maps. Everything they use is included.`
    ),
    cook_all: t("Leva todo o conteúdo do projeto.", "Takes all the project content."),
    maps_only: t(
      "Leva todos os mapas e só o que eles usam.",
      "Takes every map and only what they use."
    ),
  };

  const select = (next: string[]) => onPatch({ mapSelectionMode: "selected", selectedMaps: next });
  const toggle = (packagePath: string) =>
    select(
      selectedMaps.includes(packagePath)
        ? selectedMaps.filter((path) => path !== packagePath)
        : [...selectedMaps, packagePath]
    );

  const describeMap = (map: DiscoveredMap): string | null => {
    if (map.isDefaultGameMap) return t("Inicial", "Startup");
    if (map.isEditorStartupMap) return t("Abre no editor", "Opens in the editor");
    return map.pluginName;
  };

  return (
    <SurfaceSection
      title={t("Mapas", "Maps")}
      hint={modeHints[mode]}
      action={
        <ForgeIconButton size="sm" label={t("Procurar mapas de novo", "Look for maps again")} onClick={onRescan}>
          <RefreshCw className="w-[14px] h-[14px]" />
        </ForgeIconButton>
      }
    >
      <ForgeSegmentedControl
        layoutId="unreal-map-mode"
        label={t("Mapas", "Maps")}
        options={modes}
        value={mode}
        onChange={(next) => onPatch({ mapSelectionMode: next })}
      />

      {mode === "selected" && (
        <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--fill-tertiary)] overflow-hidden">
          <div className="p-[10px] flex flex-wrap items-center gap-[8px] border-b border-[var(--divider)]">
            <ForgeSearchField
              value={search}
              onChange={setSearch}
              placeholder={t("Buscar mapa…", "Search map…")}
              className="flex-1 min-w-[180px]"
            />
            <ForgeButton size="sm" variant="ghost" onClick={() => select(maps.map((m) => m.packagePath))}>
              {t("Todos", "All")}
            </ForgeButton>
            <ForgeButton size="sm" variant="ghost" onClick={() => select([])}>
              {t("Nenhum", "None")}
            </ForgeButton>
          </div>
          <div className="max-h-[260px] overflow-y-auto p-[6px]">
            {visibleMaps.map((map) => {
              const note = describeMap(map);
              return (
                <label
                  key={map.packagePath}
                  title={map.packagePath}
                  className="px-[8px] py-[7px] rounded-[9px] flex items-center gap-[10px] cursor-pointer hover:bg-[var(--fill-primary)] transition-colors"
                >
                  <ForgeCheckbox
                    checked={selectedMaps.includes(map.packagePath)}
                    onChange={() => toggle(map.packagePath)}
                    ariaLabel={map.name}
                  />
                  <span className="min-w-0 max-w-[45%] shrink-0 truncate text-[12.5px] leading-[16px] font-medium text-[var(--label-primary)]">
                    {map.name}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono-code text-[11px] leading-[15px] text-[var(--label-secondary)]">
                    {map.packagePath}
                  </span>
                  {note && (
                    <span className="shrink-0 text-[11.5px] leading-[15px] text-[var(--profile-ink)]">
                      {note}
                    </span>
                  )}
                </label>
              );
            })}
            {visibleMaps.length === 0 && (
              <p className="m-0 px-[8px] py-[14px] text-center text-[12px] leading-[16px] text-[var(--label-secondary)]">
                {search.trim()
                  ? t("Nenhum mapa com esse nome.", "No map with that name.")
                  : t("Nenhum .umap encontrado no projeto.", "No .umap found in the project.")}
              </p>
            )}
          </div>
        </div>
      )}
    </SurfaceSection>
  );
};
