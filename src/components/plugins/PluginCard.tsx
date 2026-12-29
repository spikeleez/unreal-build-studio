import React from "react";
import { Folder, FolderOpen, Tag } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { baseName } from "../../utils/paths";
import { ForgeChip } from "../ForgeChip";
import { ForgeIconButton } from "../ForgeIconButton";
import { HubCard } from "../hub/HubCard";
import { RunLivePanel } from "../hub/RunLivePanel";
import { QueueNotice } from "../run/QueueNotice";
import { StartProblemNotice } from "../run/StartProblemNotice";
import type { PluginSlotProps } from "./hubPlugin";
import { PluginContentsChip } from "./PluginContentsChip";
import { PluginCover } from "./PluginIcon";
import { PluginMenu } from "./PluginMenu";
import { PluginPackageButton } from "./PluginPackageButton";
import { PluginStatusLine } from "./PluginStatusLine";

export const PluginCard: React.FC<PluginSlotProps & { onRemove: () => void }> = ({
  plugin,
  onRemove,
}) => {
  const { t } = useI18n();
  const { openSurface, settings, showToast } = useWorkspace();
  const { id, packageConfig, upluginPath } = plugin.plugin;
  const outputRoot = packageConfig.outputRootDir || settings.defaultBuildsRoot;

  const openFolder = () =>
    void api.openFolderInExplorer(plugin.pluginDir).catch((e) => showToast(String(e)));

  return (
    <HubCard
      title={plugin.displayName}
      titleHint={upluginPath}
      cover={<PluginCover iconUrl={plugin.iconUrl} />}
      chips={
        <>
          {plugin.version && (
            <span
              title={t("Versão escrita no .uplugin", "Version written in the .uplugin")}
              className="h-[28px] px-[4px] inline-flex items-center gap-[6px] text-[12px] leading-[16px] font-medium text-[var(--label-secondary)]"
            >
              <Tag className="w-[13px] h-[13px]" />
              {plugin.version}
            </span>
          )}
          <PluginContentsChip plugin={plugin} />
          <ForgeChip
            icon={<Folder className="w-[13px] h-[13px]" />}
            label={t(`Os pacotes vão para ${outputRoot}`, `Packages go to ${outputRoot}`)}
            onClick={() => openSurface("plugin", { params: { pluginId: id } })}
          >
            {baseName(outputRoot)}
          </ForgeChip>
        </>
      }
      tools={
        <>
          <ForgeIconButton
            label={t("Abrir a pasta do plugin", "Open the plugin folder")}
            onClick={openFolder}
          >
            <FolderOpen className="w-[16px] h-[16px]" />
          </ForgeIconButton>
          <PluginMenu plugin={plugin} onRemove={onRemove} />
        </>
      }
      isRunning={plugin.isRunning}
      live={
        <RunLivePanel
          ownerId={id}
          cancelNote={t(
            "O último pacote pronto continua no disco.",
            "The last finished package stays on disk."
          )}
        />
      }
      idle={
        <>
          <div className="min-w-0 flex flex-col gap-[8px]">
            <PluginPackageButton plugin={plugin} />
            <QueueNotice profileId={id} />
            <StartProblemNotice ownerId={id} />
          </div>
          <PluginStatusLine plugin={plugin} />
        </>
      }
    />
  );
};
