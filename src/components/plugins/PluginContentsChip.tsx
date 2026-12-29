import React, { useRef, useState } from "react";
import { Code, PackageCheck } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { pluginContentsChoices } from "../../utils/pluginContents";
import { ForgeChip } from "../ForgeChip";
import { ForgePopover } from "../ForgePopover";
import type { PluginSlotProps } from "./hubPlugin";
import { PluginContentsField } from "./PluginContentsField";

/** Shows what the next package carries. A plugin without code has nothing to compile, so it has no chip. */
export const PluginContentsChip: React.FC<PluginSlotProps> = ({ plugin }) => {
  const { t } = useI18n();
  const { changePluginConfig } = useWorkspace();
  const [open, setOpen] = useState(false);
  const chipRef = useRef<HTMLButtonElement>(null);
  const { id, packageConfig } = plugin.plugin;
  const { contents } = packageConfig;
  const choice = pluginContentsChoices(t).find((item) => item.id === contents);
  const Icon = contents === "source_only" ? Code : PackageCheck;

  if (!plugin.hasCode || !choice) return null;
  return (
    <>
      <ForgeChip
        ref={chipRef}
        icon={<Icon className="w-[13px] h-[13px]" />}
        label={t(`Conteúdo do pacote: ${choice.label}`, `Package contents: ${choice.label}`)}
        caret
        expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        {choice.label}
      </ForgeChip>
      <ForgePopover
        open={open}
        anchorRef={chipRef}
        width={320}
        onClose={() => setOpen(false)}
        className="p-[14px]"
      >
        <PluginContentsField
          value={contents}
          onChange={(next) => changePluginConfig(id, { contents: next })}
        />
      </ForgePopover>
    </>
  );
};
