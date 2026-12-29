import React, { useRef, useState } from "react";
import { MoreHorizontal, SlidersHorizontal, Trash2 } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeMenu } from "../ForgeMenu";
import type { PluginSlotProps } from "./hubPlugin";

export const PluginMenu: React.FC<PluginSlotProps & { onRemove: () => void }> = ({
  plugin,
  onRemove,
}) => {
  const { t } = useI18n();
  const { openSurface } = useWorkspace();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <ForgeIconButton
        ref={buttonRef}
        label={t("Mais opções", "More options")}
        active={open}
        ariaHasPopup="menu"
        onClick={() => setOpen((prev) => !prev)}
      >
        <MoreHorizontal className="w-[17px] h-[17px]" />
      </ForgeIconButton>
      <ForgeMenu
        open={open}
        anchorRef={buttonRef}
        onClose={() => setOpen(false)}
        label={plugin.displayName}
        groups={[
          [
            {
              id: "options",
              label: t("Opções do pacote", "Package options"),
              icon: <SlidersHorizontal className="w-[15px] h-[15px]" />,
              onSelect: () => openSurface("plugin", { params: { pluginId: plugin.plugin.id } }),
            },
          ],
          [
            {
              id: "remove",
              label: t("Remover do Hub", "Remove from the Hub"),
              icon: <Trash2 className="w-[15px] h-[15px]" />,
              tone: "danger",
              disabled: plugin.isRunning,
              onSelect: onRemove,
            },
          ],
        ]}
      />
    </>
  );
};
