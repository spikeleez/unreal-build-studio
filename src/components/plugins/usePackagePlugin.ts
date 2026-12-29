import { pluginsApi } from "../../api/plugins";
import { useWorkspace } from "../../app/AppControllerContext";
import type { EngineInstallation } from "../../types/models";
import type { PluginProfile } from "../../types/plugins";

/** Packages a plugin once for each engine and remembers them for the next click. */
export function usePackagePlugin(): (
  plugin: PluginProfile,
  engines: readonly EngineInstallation[]
) => Promise<void> {
  const { changePluginConfig, flushPlugin, launch } = useWorkspace();
  return (plugin, engines) => {
    const engineIds = engines.map((engine) => engine.id);
    changePluginConfig(plugin.id, { engineIds });
    return launch(plugin.id, "plugin_package", async () => {
      await flushPlugin(plugin.id);
      return pluginsApi.package(plugin.id, engineIds);
    });
  };
}
