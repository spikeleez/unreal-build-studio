import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pluginsApi } from "../../api/plugins";
import { toHubPlugin, type HubPlugin } from "../../components/plugins/hubPlugin";
import { useLatestRef } from "../../hooks/useLatestRef";
import type { BuildHistoryEntry } from "../../types/models";
import type { PluginInspection, PluginPackageConfig, PluginProfile } from "../../types/plugins";
import { normalizePathKey } from "../../utils/paths";
import type { Translate } from "../types";

const AUTOSAVE_DELAY_MS = 450;

/** Null when the plugin could not be read from disk. */
type InspectionMap = Record<string, PluginInspection | null>;

export interface PluginsDeps {
  history: BuildHistoryEntry[];
  /** Plugin or project whose run is going on, or null. */
  runningId: string | null;
  showToast: (message: string) => void;
  t: Translate;
}

export interface PluginsState {
  hubPlugins: HubPlugin[];
  /** Adds every file it can, all with the same options, and returns how many entered the Hub. */
  addPlugins: (
    upluginPaths: readonly string[],
    config?: Partial<PluginPackageConfig>
  ) => Promise<number>;
  removePlugins: (pluginIds: readonly string[]) => Promise<void>;
  changePluginConfig: (pluginId: string, change: Partial<PluginPackageConfig>) => void;
  /** Writes a change that is still waiting for its delay, before a run reads the plugin. */
  flushPlugin: (pluginId: string) => Promise<void>;
  refreshPlugins: () => Promise<void>;
}

async function inspect(upluginPath: string): Promise<InspectionMap> {
  const info = await pluginsApi.inspect(upluginPath).catch(() => null);
  return { [normalizePathKey(upluginPath)]: info };
}

function compareByCreation(a: PluginProfile, b: PluginProfile): number {
  return a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name);
}

export function usePlugins({ history, runningId, showToast, t }: PluginsDeps): PluginsState {
  const [plugins, setPlugins] = useState<PluginProfile[]>([]);
  const [inspections, setInspections] = useState<InspectionMap>({});
  const pluginsRef = useRef<PluginProfile[]>(plugins);
  const saveTimersRef = useRef<Map<string, number>>(new Map());
  const reportRef = useLatestRef((e: unknown) =>
    showToast(t(`Erro ao salvar o plugin: ${String(e)}`, `Failed to save the plugin: ${String(e)}`))
  );

  const update = useCallback((next: PluginProfile[]) => {
    pluginsRef.current = next;
    setPlugins(next);
  }, []);

  const inspectPaths = useCallback(async (paths: readonly string[]) => {
    const results = await Promise.all(paths.map(inspect));
    setInspections((prev) => Object.assign({ ...prev }, ...results));
  }, []);

  const refreshPlugins = useCallback(async () => {
    const list = await pluginsApi.list().catch(() => null);
    if (!list) return;
    update(list);
    await inspectPaths(list.map((plugin) => plugin.upluginPath));
  }, [inspectPaths, update]);

  useEffect(() => void refreshPlugins(), [refreshPlugins]);

  const addPlugins = useCallback<PluginsState["addPlugins"]>(
    async (upluginPaths, config) => {
      const added: PluginProfile[] = [];
      try {
        for (const path of upluginPaths) {
          const plugin = await pluginsApi.add(path);
          added.push(plugin);
          if (!config) continue;
          const packageConfig = { ...plugin.packageConfig, ...config };
          added[added.length - 1] = await pluginsApi.save({ ...plugin, packageConfig });
        }
      } finally {
        update([...pluginsRef.current, ...added]);
        await inspectPaths(added.map((plugin) => plugin.upluginPath));
      }
      return added.length;
    },
    [inspectPaths, update]
  );

  const cancelPendingSave = useCallback((pluginId: string): boolean => {
    const timer = saveTimersRef.current.get(pluginId);
    if (timer === undefined) return false;
    window.clearTimeout(timer);
    return saveTimersRef.current.delete(pluginId);
  }, []);

  const saveLatest = useCallback(async (pluginId: string) => {
    const latest = pluginsRef.current.find((plugin) => plugin.id === pluginId);
    if (latest) await pluginsApi.save(latest);
  }, []);

  const flushPlugin = useCallback<PluginsState["flushPlugin"]>(
    async (pluginId) => {
      if (cancelPendingSave(pluginId)) await saveLatest(pluginId);
    },
    [cancelPendingSave, saveLatest]
  );

  const removePlugins = useCallback<PluginsState["removePlugins"]>(
    async (pluginIds) => {
      pluginIds.forEach(cancelPendingSave);
      update(await pluginsApi.remove([...pluginIds]));
    },
    [cancelPendingSave, update]
  );

  const changePluginConfig = useCallback<PluginsState["changePluginConfig"]>(
    (pluginId, change) => {
      update(
        pluginsRef.current.map((plugin) =>
          plugin.id === pluginId
            ? { ...plugin, packageConfig: { ...plugin.packageConfig, ...change } }
            : plugin
        )
      );
      cancelPendingSave(pluginId);
      const timer = window.setTimeout(() => {
        saveTimersRef.current.delete(pluginId);
        void saveLatest(pluginId).catch(reportRef.current);
      }, AUTOSAVE_DELAY_MS);
      saveTimersRef.current.set(pluginId, timer);
    },
    [cancelPendingSave, reportRef, saveLatest, update]
  );

  const hubPlugins = useMemo(
    () =>
      [...plugins]
        .sort(compareByCreation)
        .map((plugin) =>
          toHubPlugin(
            plugin,
            inspections[normalizePathKey(plugin.upluginPath)],
            history,
            plugin.id === runningId
          )
        ),
    [plugins, inspections, history, runningId]
  );

  return {
    hubPlugins,
    addPlugins,
    removePlugins,
    changePluginConfig,
    flushPlugin,
    refreshPlugins,
  };
}
