import React, { useEffect, useState } from "react";
import { FolderOpen } from "lucide-react";
import { pluginsApi } from "../../api/plugins";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useI18n } from "../../i18n";
import { countOf } from "../../utils/plural";
import { pluginContentsChoices } from "../../utils/pluginContents";
import { pluginEngines, rememberedEngines } from "../../utils/pluginPackages";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeSegmentedControl } from "../ForgeSegmentedControl";
import { ForgeFieldLabel, ForgeTextField } from "../ForgeUI";
import {
  SurfaceBody,
  SurfaceDisclosure,
  SurfaceRow,
  SurfaceRows,
  SurfaceSection,
  SurfaceToggleRow,
} from "../surface/ForgeSurface";
import type { HubPlugin } from "./hubPlugin";
import { PluginPlatformField } from "./PluginPlatformField";

/** Folder of the next package, computed by the backend with the options on the screen. */
function useOutputPreview(plugin: HubPlugin): string {
  const { visibleEngines, flushPlugin } = useWorkspace();
  const [preview, setPreview] = useState("");
  const { id, packageConfig } = plugin.plugin;
  const engine =
    rememberedEngines(plugin.plugin, visibleEngines)[0] ?? pluginEngines(visibleEngines)[0];
  const engineId = engine?.id ?? "";

  useEffect(() => {
    let alive = true;
    if (!engineId) return;
    void flushPlugin(id)
      .then(() => pluginsApi.previewOutput(id, engineId))
      .then((path) => alive && setPreview(path))
      .catch(() => alive && setPreview(""));
    return () => {
      alive = false;
    };
  }, [engineId, flushPlugin, id, packageConfig.outputRootDir, plugin.version]);

  return preview;
}

const PluginOptions: React.FC<{ plugin: HubPlugin }> = ({ plugin }) => {
  const { t } = useI18n();
  const { changePluginConfig, settings, showToast, visibleEngines } = useWorkspace();
  const outputPreview = useOutputPreview(plugin);
  const { id, packageConfig: config } = plugin.plugin;
  const patch = (change: Partial<typeof config>) => changePluginConfig(id, change);
  const contentsChoices = pluginContentsChoices(t);
  const outputRoot = config.outputRootDir || settings.defaultBuildsRoot;
  const besides = plugin.dependencies.filter((dependency) => dependency.upluginPath);

  const pickFolder = async () => {
    const folder = await api.pickFolder(t("Escolher pasta", "Pick a folder"), outputRoot || undefined);
    if (folder) patch({ outputRootDir: folder });
  };

  const advancedCount = [config.unversioned, Boolean(config.extraArgs.trim())].filter(Boolean).length;

  return (
    <SurfaceBody>
      <SurfaceSection
        title={t("Conteúdo do pacote", "Package contents")}
        hint={contentsChoices.find((choice) => choice.id === config.contents)?.hint}
      >
        <ForgeSegmentedControl
          label={t("Conteúdo do pacote", "Package contents")}
          options={contentsChoices}
          value={config.contents}
          onChange={(next) => patch({ contents: next })}
        />
        <PluginPlatformField
          platforms={config.platforms}
          engines={rememberedEngines(plugin.plugin, visibleEngines)}
          onChange={(platforms) => patch({ platforms })}
        />
        <SurfaceRows>
          <SurfaceToggleRow
            label={t("Conferir os includes", "Check the includes")}
            hint={t(
              "Compila sem PCH e sem Unity, como a Fab confere. Demora mais.",
              "Compiles without PCH and Unity, as Fab checks it. Takes longer."
            )}
            checked={config.strictIncludes}
            onChange={(strictIncludes) => patch({ strictIncludes })}
          />
        </SurfaceRows>
      </SurfaceSection>

      <SurfaceSection title={t("Destino", "Destination")}>
        <SurfaceRows>
          <SurfaceRow label={t("Pasta", "Folder")} hint={outputPreview || undefined} stacked>
            <ForgeTextField
              aria-label={t("Pasta dos pacotes", "Package folder")}
              value={config.outputRootDir}
              onChange={(e) => patch({ outputRootDir: e.target.value })}
              placeholder={settings.defaultBuildsRoot}
              actionLabel={t("Procurar…", "Browse…")}
              onAction={() => void pickFolder()}
            />
            <ForgeIconButton
              label={t("Abrir no Explorer", "Open in Explorer")}
              disabled={!outputRoot}
              onClick={() =>
                void api.openFolderInExplorer(outputRoot).catch((e) => showToast(String(e)))
              }
            >
              <FolderOpen className="w-[16px] h-[16px]" />
            </ForgeIconButton>
          </SurfaceRow>
          <SurfaceToggleRow
            label={t("Gerar .zip", "Create a .zip")}
            hint={t("Um arquivo para cada versão da Unreal.", "One file for each Unreal version.")}
            checked={config.createZip}
            onChange={(createZip) => patch({ createZip })}
          />
        </SurfaceRows>
      </SurfaceSection>

      {besides.length > 0 && (
        <SurfaceDisclosure
          id="plugin_dependencies"
          title={t("Depende de outros plugins", "Depends on other plugins")}
          summary={countOf(besides.length, "plugin", "plugins")}
        >
          <p className="m-0 text-[11.5px] leading-[16px] text-[var(--label-secondary)]">
            {t(
              "Entram só para compilar e não vão no pacote. A Unreal aceita isso a partir da 5.8.",
              "Used only to compile and left out of the package. Unreal accepts this from 5.8 on."
            )}
          </p>
          <ul className="m-0 p-0 list-none flex flex-col gap-[6px]">
            {besides.map((dependency) => (
              <li
                key={dependency.name}
                title={dependency.upluginPath}
                className="min-w-0 truncate text-[12.5px] leading-[17px] text-[var(--label-primary)]"
              >
                {dependency.name}
              </li>
            ))}
          </ul>
        </SurfaceDisclosure>
      )}

      <SurfaceDisclosure
        id="plugin_advanced"
        title={t("Avançado", "Advanced")}
        summary={advancedCount > 0 ? String(advancedCount) : undefined}
        flush
      >
        <SurfaceToggleRow
          label={t("Não gravar a versão da engine", "Leave out the engine version")}
          hint={t(
            "O .uplugin sai sem EngineVersion, e a Unreal não avisa quando ele é aberto em outra versão.",
            "The .uplugin goes without EngineVersion, and Unreal does not warn when another version opens it."
          )}
          checked={config.unversioned}
          onChange={(unversioned) => patch({ unversioned })}
        />
        <div className="px-[14px] py-[12px]">
          <ForgeFieldLabel label={t("Argumentos extras do BuildPlugin", "Extra BuildPlugin arguments")}>
            <ForgeTextField
              aria-label={t("Argumentos extras do BuildPlugin", "Extra BuildPlugin arguments")}
              value={config.extraArgs}
              onChange={(e) => patch({ extraArgs: e.target.value })}
              placeholder="-NoDeleteHostProject"
            />
          </ForgeFieldLabel>
        </div>
      </SurfaceDisclosure>
    </SurfaceBody>
  );
};

/** How a plugin is packaged. The engines are chosen on the card, in the click that packages it. */
export const PluginSurface: React.FC<SurfaceProps<"plugin">> = ({ params }) => {
  const { t } = useI18n();
  const { hubPlugins } = useWorkspace();
  const plugin = hubPlugins.find((item) => item.plugin.id === params.pluginId);
  if (plugin) return <PluginOptions plugin={plugin} />;
  return (
    <SurfaceBody>
      <p className="m-0 text-[12.5px] leading-[17px] text-[var(--label-secondary)]">
        {t("Este plugin saiu do Hub.", "This plugin left the Hub.")}
      </p>
    </SurfaceBody>
  );
};
