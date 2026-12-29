import { useCallback, useMemo, useState } from "react";
import type { HubPlugin } from "../plugins/hubPlugin";
import { hasRunningProject, type HubGroup } from "./hubGroups";
import type { HubProject } from "./hubProject";

interface SelectedKeys {
  projects: ReadonlySet<string>;
  engines: ReadonlySet<string>;
  plugins: ReadonlySet<string>;
}

export interface HubSelection {
  active: boolean;
  hasProject: (project: HubProject) => boolean;
  hasEngine: (group: HubGroup) => boolean;
  hasPlugin: (plugin: HubPlugin) => boolean;
  start: () => void;
  stop: () => void;
  /** An engine leaves the Hub with its projects, so they are selected together. */
  toggleEngine: (group: HubGroup, selected: boolean) => void;
  /** Leaving a project out also leaves out its engine. */
  toggleProjects: (group: HubGroup, projects: readonly HubProject[], selected: boolean) => void;
  togglePlugins: (plugins: readonly HubPlugin[], selected: boolean) => void;
  toggleAll: (
    groups: readonly HubGroup[],
    plugins: readonly HubPlugin[],
    selected: boolean
  ) => void;
}

const NOTHING: SelectedKeys = { projects: new Set(), engines: new Set(), plugins: new Set() };

function withKeys(
  current: ReadonlySet<string>,
  keys: readonly string[],
  selected: boolean
): ReadonlySet<string> {
  const next = new Set(current);
  for (const key of keys) {
    if (selected) next.add(key);
    else next.delete(key);
  }
  return next;
}

function toggleGroup(current: SelectedKeys, group: HubGroup, selected: boolean): SelectedKeys {
  const removable = group.projects.filter((p) => !p.isRunning).map((p) => p.profile.id);
  const engineKeys = group.engine && !hasRunningProject(group) ? [group.key] : [];
  return {
    ...current,
    projects: withKeys(current.projects, removable, selected),
    engines: withKeys(current.engines, engineKeys, selected),
  };
}

function togglePluginKeys(
  current: SelectedKeys,
  plugins: readonly HubPlugin[],
  selected: boolean
): SelectedKeys {
  const removable = plugins.filter((p) => !p.isRunning).map((p) => p.plugin.id);
  return { ...current, plugins: withKeys(current.plugins, removable, selected) };
}

/** Projects, engines and plugins picked to leave the Hub together. */
export function useHubSelection(): HubSelection {
  const [keys, setKeys] = useState<SelectedKeys | null>(null);

  const start = useCallback(() => setKeys(NOTHING), []);
  const stop = useCallback(() => setKeys(null), []);

  const toggleEngine = useCallback<HubSelection["toggleEngine"]>(
    (group, selected) => setKeys((prev) => toggleGroup(prev ?? NOTHING, group, selected)),
    []
  );
  const toggleProjects = useCallback<HubSelection["toggleProjects"]>(
    (group, projects, selected) =>
      setKeys((prev) => {
        const current = prev ?? NOTHING;
        const ids = projects.filter((p) => !p.isRunning).map((p) => p.profile.id);
        return {
          ...current,
          projects: withKeys(current.projects, ids, selected),
          engines: selected ? current.engines : withKeys(current.engines, [group.key], false),
        };
      }),
    []
  );
  const togglePlugins = useCallback<HubSelection["togglePlugins"]>(
    (plugins, selected) =>
      setKeys((prev) => togglePluginKeys(prev ?? NOTHING, plugins, selected)),
    []
  );
  const toggleAll = useCallback<HubSelection["toggleAll"]>(
    (groups, plugins, selected) =>
      setKeys((prev) =>
        togglePluginKeys(
          groups.reduce((current, group) => toggleGroup(current, group, selected), prev ?? NOTHING),
          plugins,
          selected
        )
      ),
    []
  );

  return useMemo(() => {
    const current = keys ?? NOTHING;
    return {
      active: keys !== null,
      hasProject: (project) => current.projects.has(project.profile.id),
      hasEngine: (group) => current.engines.has(group.key),
      hasPlugin: ({ plugin }) => current.plugins.has(plugin.id),
      start,
      stop,
      toggleEngine,
      toggleProjects,
      togglePlugins,
      toggleAll,
    };
  }, [keys, start, stop, toggleEngine, toggleProjects, togglePlugins, toggleAll]);
}
