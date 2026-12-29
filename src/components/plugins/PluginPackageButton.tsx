import React, { useState } from "react";
import { Package } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { EngineInstallation } from "../../types/models";
import { engineTitle } from "../../utils/format";
import { rememberedEngines } from "../../utils/pluginPackages";
import { FocusedView, SplitRunButton } from "../run/SplitRunButton";
import type { PluginSlotProps } from "./hubPlugin";
import { PluginPackagePanel } from "./PluginPackagePanel";
import { usePackagePlugin } from "./usePackagePlugin";

const PANEL_WIDTH = 348;

/** One click repeats the engines of the last package. The first click, like the arrow, asks for them. */
export const PluginPackageButton: React.FC<PluginSlotProps> = ({ plugin }) => {
  const { t } = useI18n();
  const { openSurface, visibleEngines } = useWorkspace();
  const packagePlugin = usePackagePlugin();
  const [open, setOpen] = useState(false);
  const remembered = rememberedEngines(plugin.plugin, visibleEngines);

  const run = (engines: EngineInstallation[]) => {
    setOpen(false);
    void packagePlugin(plugin.plugin, engines);
  };

  const openOptions = () => {
    setOpen(false);
    openSurface("plugin", { params: { pluginId: plugin.plugin.id } });
  };

  return (
    <SplitRunButton
      icon={<Package className="w-[14px] h-[14px]" />}
      label={t("Empacotar", "Package")}
      detail={remembered.map(engineTitle).join(", ")}
      menuLabel={t("Escolher a versão da Unreal", "Choose the Unreal version")}
      open={open}
      popoverWidth={PANEL_WIDTH}
      disabled={plugin.isMissing}
      onRun={() => (remembered.length > 0 ? run(remembered) : setOpen(true))}
      onOpenChange={setOpen}
    >
      <FocusedView>
        <PluginPackagePanel plugin={plugin} onRun={run} onMoreOptions={openOptions} />
      </FocusedView>
    </SplitRunButton>
  );
};
