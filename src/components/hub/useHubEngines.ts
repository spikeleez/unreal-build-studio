import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import type { EngineInstallation } from "../../types/models";
import { getEngineFolderLabel } from "../../utils/format";
import { isSamePath, normalizePathKey } from "../../utils/paths";

export type AddEngineResult = "added" | "cancelled" | "not_an_engine";

export interface HubEngineActions {
  moveEngine: (engine: EngineInstallation, delta: -1 | 1) => Promise<void>;
  hideEngines: (engines: readonly EngineInstallation[]) => Promise<void>;
  restoreEngine: (engine: EngineInstallation) => Promise<void>;
  addEngineFromFolder: () => Promise<AddEngineResult>;
}

/** Which engines the Hub lists and in which order. Installs on disk are never touched. */
export function useHubEngines(): HubEngineActions {
  const { visibleEngines, settings, persistSettings, rescanEnvironment, showToast, t } =
    useWorkspace();

  const withoutHidden = (dir: string): string[] =>
    (settings.hiddenEngines ?? []).filter((hidden) => !isSamePath(hidden, dir));

  const moveEngine: HubEngineActions["moveEngine"] = async (engine, delta) => {
    const order = visibleEngines.map((e) => normalizePathKey(e.installDir));
    const from = order.indexOf(normalizePathKey(engine.installDir));
    const to = from + delta;
    if (from < 0 || to < 0 || to >= order.length) return;
    [order[from], order[to]] = [order[to], order[from]];
    await persistSettings({ ...settings, engineOrder: order });
  };

  const hideEngines: HubEngineActions["hideEngines"] = async (engines) => {
    const leaving = new Set(engines.map((engine) => normalizePathKey(engine.installDir)));
    const stays = (dir: string) => !leaving.has(normalizePathKey(dir));
    await persistSettings({
      ...settings,
      customEngines: settings.customEngines.filter(stays),
      hiddenEngines: [...(settings.hiddenEngines ?? []).filter(stays), ...leaving],
    });
  };

  const restoreEngine: HubEngineActions["restoreEngine"] = async (engine) => {
    await persistSettings({ ...settings, hiddenEngines: withoutHidden(engine.installDir) });
    const label = getEngineFolderLabel(engine);
    showToast(t(`${label} adicionada ao Hub.`, `${label} added to the Hub.`));
  };

  const addEngineFromFolder: HubEngineActions["addEngineFromFolder"] = async () => {
    const picked = await api.pickFolder(
      t(
        "Selecionar pasta da Unreal Engine (ex.: UE_5.8)",
        "Select Unreal Engine folder (e.g. UE_5.8)"
      )
    );
    if (!picked) return "cancelled";
    const known = settings.customEngines.some((dir) => isSamePath(dir, picked));
    await persistSettings({
      ...settings,
      customEngines: known ? settings.customEngines : [...settings.customEngines, picked],
      hiddenEngines: withoutHidden(picked),
    });
    await rescanEnvironment();
    const engines = await api.discoverEngines().catch(() => []);
    return engines.some((e) => isSamePath(e.installDir, picked)) ? "added" : "not_an_engine";
  };

  return { moveEngine, hideEngines, restoreEngine, addEngineFromFolder };
}
