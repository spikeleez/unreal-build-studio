import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FolderOpen, Loader2, RefreshCw } from "lucide-react";
import { pluginsApi } from "../../api/plugins";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useLatestRef } from "../../hooks/useLatestRef";
import { useI18n } from "../../i18n";
import type { DiscoveredPlugin, PluginContents } from "../../types/plugins";
import {
  matchesPluginSearch,
  toDetectedPlugins,
  type DetectedPlugin,
} from "../../utils/detectedPlugins";
import { DEFAULT_PLUGIN_CONTENTS } from "../../utils/pluginContents";
import { countOf } from "../../utils/plural";
import { collectProjectSearchRoots } from "../../utils/projectSearchRoots";
import { ForgeCheckRow } from "../ForgeCheckRow";
import { ForgeButton, ForgeModal, ForgeSearchField, ForgeSelect } from "../ForgeUI";
import { SurfaceRows } from "../surface/ForgeSurface";
import { PluginContentsField } from "./PluginContentsField";
import { PluginIcon } from "./PluginIcon";

/** Lists longer than this get a search field. */
const SEARCH_THRESHOLD = 8;

interface PluginScan {
  found: DiscoveredPlugin[];
  scanning: boolean;
  scan: () => Promise<void>;
}

/** Looks inside the projects of the PC every time the window opens. */
function usePluginScan(open: boolean): PluginScan {
  const { profiles, showToast } = useWorkspace();
  const [found, setFound] = useState<DiscoveredPlugin[]>([]);
  const [scanning, setScanning] = useState(false);
  const depsRef = useLatestRef({ profiles, showToast });

  const scan = useCallback(async () => {
    setScanning(true);
    try {
      setFound(await pluginsApi.discover(collectProjectSearchRoots(depsRef.current.profiles)));
    } catch (e) {
      depsRef.current.showToast(String(e));
    } finally {
      setScanning(false);
    }
  }, [depsRef]);

  useEffect(() => {
    if (open) void scan();
  }, [open, scan]);

  return { found, scanning, scan };
}

/** Plugins found in the projects of the PC, one line for each, or a `.uplugin` picked by hand. */
export const AddPluginModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { t } = useI18n();
  const { addPlugins, hubPlugins, showToast } = useWorkspace();
  const { found, scanning, scan } = usePluginScan(open);
  /** Chosen copy of each selected plugin, by the key of the plugin. */
  const [selected, setSelected] = useState<ReadonlyMap<string, string>>(new Map());
  const [search, setSearch] = useState("");
  const [contents, setContents] = useState<PluginContents>(DEFAULT_PLUGIN_CONTENTS);
  const [adding, setAdding] = useState(false);

  const items = useMemo(
    () => toDetectedPlugins(found, hubPlugins.map(({ plugin }) => plugin.upluginPath)),
    [found, hubPlugins]
  );
  const visible = items.filter((item) => matchesPluginSearch(item, search));

  useEffect(() => {
    if (!open) return;
    setSelected(new Map());
    setSearch("");
    setContents(DEFAULT_PLUGIN_CONTENTS);
  }, [open]);

  const choose = (item: DetectedPlugin, upluginPath: string | null) =>
    setSelected((current) => {
      const next = new Map(current);
      if (upluginPath) next.set(item.key, upluginPath);
      else next.delete(item.key);
      return next;
    });

  const add = async (paths: readonly string[]) => {
    setAdding(true);
    try {
      const added = await addPlugins(paths, { contents });
      onClose();
      showToast(
        t(
          `${countOf(added, "plugin adicionado", "plugins adicionados")} ao Hub.`,
          `${countOf(added, "plugin", "plugins")} added to the Hub.`
        )
      );
    } catch (e) {
      showToast(String(e));
    } finally {
      setAdding(false);
    }
  };

  const browse = async () => {
    const path = await api.pickFile(t("Selecionar o .uplugin", "Select the .uplugin"), [
      { name: "Unreal Plugin", extensions: ["uplugin"] },
    ]);
    if (path) await add([path]);
  };

  const describe = ({ plugin }: DetectedPlugin): string => {
    const [first] = plugin.copies;
    if (plugin.copies.length === 1) return first.projectName;
    return t(
      `Em ${plugin.copies.length} projetos, o mais novo é o do ${first.projectName}`,
      `In ${plugin.copies.length} projects, the newest is in ${first.projectName}`
    );
  };

  const title = t("Adicionar plugin", "Add a plugin");

  const renderItem = (item: DetectedPlugin) => {
    const { plugin } = item;
    const chosen = selected.get(item.key) ?? null;
    return (
      <div key={item.key}>
        <ForgeCheckRow
          title={plugin.friendlyName}
          detail={describe(item)}
          tag={item.inHub ? t("Já no Hub", "In the Hub") : plugin.copies[0].version}
          icon={<PluginIcon iconUrl={plugin.iconDataUrl} className="w-[26px] h-[26px]" />}
          checked={item.inHub || chosen !== null}
          disabled={item.inHub || adding}
          onChange={(checked) => choose(item, checked ? plugin.copies[0].upluginPath : null)}
        />
        {chosen !== null && plugin.copies.length > 1 && (
          <div className="pl-[43px] pr-[14px] pb-[12px] flex items-center gap-[10px]">
            <span className="shrink-0 text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
              {t("Usar o do projeto", "Use the one in")}
            </span>
            <ForgeSelect
              aria-label={t(`Cópia do ${plugin.friendlyName}`, `Copy of ${plugin.friendlyName}`)}
              value={chosen}
              onChange={(e) => choose(item, e.target.value)}
            >
              {plugin.copies.map((copy) => (
                <option key={copy.upluginPath} value={copy.upluginPath}>
                  {[copy.projectName, copy.version].filter(Boolean).join(" · ")}
                </option>
              ))}
            </ForgeSelect>
          </div>
        )}
      </div>
    );
  };

  return (
    <ForgeModal
      open={open}
      onClose={onClose}
      dismissible={!adding}
      label={title}
      maxWidth="max-w-[600px]"
      footer={
        <>
          <ForgeButton variant="ghost" disabled={adding} onClick={onClose}>
            {t("Fechar", "Close")}
          </ForgeButton>
          <ForgeButton disabled={adding} onClick={() => void browse()}>
            <FolderOpen className="w-[14px] h-[14px]" />
            {t("Escolher arquivo", "Choose a file")}
          </ForgeButton>
          {items.some((item) => !item.inHub) && (
            <ForgeButton
              variant="primary"
              disabled={adding || selected.size === 0}
              onClick={() => void add([...selected.values()])}
            >
              {adding && <Loader2 className="w-[14px] h-[14px] animate-spin" />}
              {t(`Adicionar ${selected.size}`, `Add ${selected.size}`)}
            </ForgeButton>
          )}
        </>
      }
    >
      <div className="flex items-center justify-between gap-[12px]">
        <h2 className="m-0 min-w-0 truncate text-[16px] leading-[21px] font-semibold text-[var(--label-primary)]">
          {title}
          {items.length > 0 && (
            <span className="ml-[8px] text-[12.5px] font-normal text-[var(--label-secondary)]">
              {t(
                `${countOf(items.length, "encontrado", "encontrados")} nos projetos deste PC`,
                `${items.length} found in the projects of this PC`
              )}
            </span>
          )}
        </h2>
        <ForgeButton
          size="sm"
          variant="ghost"
          disabled={scanning || adding}
          title={t("Procurar de novo", "Search again")}
          aria-label={t("Procurar de novo", "Search again")}
          onClick={() => void scan()}
        >
          <RefreshCw className={`w-[14px] h-[14px] ${scanning ? "animate-spin" : ""}`} />
        </ForgeButton>
      </div>
      <PluginContentsField value={contents} onChange={setContents} />
      {items.length > SEARCH_THRESHOLD && (
        <ForgeSearchField
          className="shrink-0"
          value={search}
          onChange={setSearch}
          placeholder={t("Plugin ou projeto…", "Plugin or project…")}
        />
      )}
      {visible.length > 0 && <SurfaceRows>{visible.map(renderItem)}</SurfaceRows>}
      {visible.length === 0 && (
        <p className="m-0 py-[26px] text-center text-[13px] leading-[18px] text-[var(--label-secondary)]">
          {scanning
            ? t("Procurando plugins nos projetos…", "Looking for plugins in the projects…")
            : items.length > 0
              ? t("Nada encontrado com esse nome.", "Nothing matches this name.")
              : t(
                  "Nenhum plugin nos projetos deste PC. Escolha o arquivo .uplugin.",
                  "No plugins in the projects of this PC. Choose the .uplugin file."
                )}
        </p>
      )}
    </ForgeModal>
  );
};
