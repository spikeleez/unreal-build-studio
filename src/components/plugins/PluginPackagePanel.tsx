import React, { useState } from "react";
import { Package, SlidersHorizontal } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { EngineInstallation } from "../../types/models";
import { engineTitle, formatRelativePtBr } from "../../utils/format";
import { lastRunOnEngine, pluginEngines, rememberedEngines } from "../../utils/pluginPackages";
import { buildStatusLabel } from "../../utils/runResults";
import { BuildStatusIcon } from "../BuildStatusIcon";
import { ForgeButton, ForgeCheckboxMark } from "../ForgeUI";
import type { HubPlugin } from "./hubPlugin";
import { PluginPlatformField } from "./PluginPlatformField";

const EngineRow: React.FC<{
  plugin: HubPlugin;
  engine: EngineInstallation;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ plugin, engine, checked, onChange }) => {
  const { t, lang } = useI18n();
  const { history } = useWorkspace();
  const last = lastRunOnEngine(history, plugin.plugin.id, engine.id);

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      title={engine.installDir}
      onClick={() => onChange(!checked)}
      className="w-full min-h-[36px] rounded-[8px] px-[9px] py-[6px] flex items-center gap-[10px] text-left cursor-pointer transition-colors hover:bg-[var(--fill-hover)] group"
    >
      <ForgeCheckboxMark checked={checked} />
      <span className="min-w-0 flex-1 truncate text-[12.5px] leading-[17px] font-medium text-[var(--label-primary)]">
        {engineTitle(engine)}
      </span>
      {last && (
        <span
          title={buildStatusLabel(last.status, t)}
          className="shrink-0 flex items-center gap-[5px] text-[11.5px] leading-[15px] text-[var(--label-secondary)]"
        >
          <BuildStatusIcon status={last.status} />
          {[last.status === "success" && last.version, formatRelativePtBr(last.finishedAt, lang)]
            .filter(Boolean)
            .join(" · ")}
        </span>
      )}
    </button>
  );
};

/** Which engines and platforms the next package is for. */
export const PluginPackagePanel: React.FC<{
  plugin: HubPlugin;
  onRun: (engines: EngineInstallation[]) => void;
  onMoreOptions: () => void;
}> = ({ plugin, onRun, onMoreOptions }) => {
  const { t } = useI18n();
  const { visibleEngines, changePluginConfig } = useWorkspace();
  const { packageConfig, id } = plugin.plugin;
  const engines = pluginEngines(visibleEngines);
  const [chosenIds, setChosenIds] = useState<ReadonlySet<string>>(() => {
    const remembered = rememberedEngines(plugin.plugin, visibleEngines);
    return new Set((remembered.length > 0 ? remembered : engines.slice(0, 1)).map((e) => e.id));
  });
  const chosen = engines.filter((engine) => chosenIds.has(engine.id));

  const choose = (engine: EngineInstallation, checked: boolean) =>
    setChosenIds((current) => {
      const next = new Set(current);
      if (checked) next.add(engine.id);
      else next.delete(engine.id);
      return next;
    });

  if (engines.length === 0) {
    return (
      <p className="m-0 p-[16px] text-[12.5px] leading-[18px] text-[var(--label-secondary)]">
        {t(
          "Instale uma Unreal Engine pelo Epic Games Launcher para empacotar plugins. Engines compiladas do código-fonte não servem para isso.",
          "Install an Unreal Engine with the Epic Games Launcher to package plugins. Engines compiled from source cannot be used for it."
        )}
      </p>
    );
  }

  const runLabel = (): string => {
    if (chosen.length === 0) return t("Escolha uma engine", "Choose an engine");
    return chosen.length === 1
      ? t(`Empacotar para ${engineTitle(chosen[0])}`, `Package for ${engineTitle(chosen[0])}`)
      : t(`Empacotar para ${chosen.length} engines`, `Package for ${chosen.length} engines`);
  };

  return (
    <>
      <div className="p-[6px] pt-[12px]">
        <h4 className="m-0 px-[9px] pb-[6px] text-[12px] leading-[15px] font-semibold text-[var(--label-secondary)]">
          {t("Versão da Unreal", "Unreal version")}
        </h4>
        {engines.map((engine) => (
          <EngineRow
            key={engine.id}
            plugin={plugin}
            engine={engine}
            checked={chosenIds.has(engine.id)}
            onChange={(checked) => choose(engine, checked)}
          />
        ))}
      </div>
      <div className="px-[15px] py-[12px] border-t border-[var(--divider)]">
        <PluginPlatformField
          platforms={packageConfig.platforms}
          engines={chosen}
          onChange={(platforms) => changePluginConfig(id, { platforms })}
        />
      </div>
      <div className="p-[6px] border-t border-[var(--divider)]">
        <button
          type="button"
          onClick={onMoreOptions}
          className="w-full h-[34px] rounded-[8px] px-[9px] flex items-center gap-[10px] text-left text-[12.5px] leading-[16px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors"
        >
          <SlidersHorizontal className="w-[14px] h-[14px] shrink-0" />
          {t("Destino, ZIP, Fab e outras opções", "Destination, ZIP, Fab and other options")}
        </button>
      </div>
      <div className="sticky bottom-0 px-[14px] py-[12px] border-t border-[var(--divider)] bg-[var(--surface-popover)]">
        <ForgeButton
          variant="primary"
          disabled={chosen.length === 0}
          className="w-full"
          onClick={() => onRun(chosen)}
        >
          <Package className="w-[14px] h-[14px]" />
          <span className="min-w-0 truncate">{runLabel()}</span>
        </ForgeButton>
      </div>
    </>
  );
};
