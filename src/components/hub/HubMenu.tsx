import React, { useMemo, useRef, useState } from "react";
import {
  ChevronsDownUp,
  ChevronsUpDown,
  ListChecks,
  MoreHorizontal,
  RefreshCw,
  ScanSearch,
} from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { ForgeMenu } from "../ForgeMenu";
import { PLUGIN_GROUP_KEY } from "../plugins/PluginGroup";
import { TitleBarButton } from "../shell/TitleBarButton";
import { buildHubGroups } from "./hubGroups";
import type { CollapsedGroups } from "./useCollapsedGroups";

export interface HubMenuProps {
  collapsedGroups: CollapsedGroups;
  onSelectMany: () => void;
  onAudit: () => void;
}

/** Actions over the whole Hub. In the title bar they are at hand with or without an engine. */
export const HubMenu: React.FC<HubMenuProps> = ({ collapsedGroups, onSelectMany, onAudit }) => {
  const { t } = useI18n();
  const {
    closeSurface,
    hubPlugins,
    hubProjects,
    refreshHubProjects,
    refreshPlugins,
    rescanEnvironment,
    visibleEngines,
  } = useWorkspace();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const groupKeys = useMemo(() => {
    const keys = buildHubGroups(visibleEngines, hubProjects).map((group) => group.key);
    return keys.length > 0 || hubPlugins.length > 0 ? [...keys, PLUGIN_GROUP_KEY] : keys;
  }, [visibleEngines, hubProjects, hubPlugins]);
  const allCollapsed = groupKeys.length > 0 && groupKeys.every(collapsedGroups.isCollapsed);
  const label = t("Organizar", "Organize");

  return (
    <>
      <TitleBarButton
        ref={buttonRef}
        label={label}
        icon={<MoreHorizontal className="w-[16px] h-[16px]" />}
        active={open}
        onClick={() => setOpen((prev) => !prev)}
      />
      <ForgeMenu
        open={open}
        anchorRef={buttonRef}
        onClose={() => setOpen(false)}
        label={label}
        width={252}
        groups={[
          [
            {
              id: "select",
              label: t("Remover vários do Hub", "Remove several from the Hub"),
              icon: <ListChecks className="w-[15px] h-[15px]" />,
              disabled: groupKeys.length === 0,
              onSelect: () => {
                closeSurface();
                onSelectMany();
              },
            },
            {
              id: "audit",
              label: t("Verificar projetos", "Check projects"),
              icon: <ScanSearch className="w-[15px] h-[15px]" />,
              disabled: hubProjects.length === 0,
              onSelect: () => {
                closeSurface();
                onAudit();
              },
            },
          ],
          [
            {
              id: "collapse",
              label: allCollapsed
                ? t("Expandir tudo", "Expand all")
                : t("Recolher tudo", "Collapse all"),
              icon: allCollapsed ? (
                <ChevronsUpDown className="w-[15px] h-[15px]" />
              ) : (
                <ChevronsDownUp className="w-[15px] h-[15px]" />
              ),
              disabled: groupKeys.length === 0,
              onSelect: () => collapsedGroups.setCollapsed(groupKeys, !allCollapsed),
            },
            {
              id: "reload",
              label: t("Recarregar", "Reload"),
              icon: <RefreshCw className="w-[15px] h-[15px]" />,
              onSelect: () => {
                void refreshHubProjects();
                void refreshPlugins();
                void rescanEnvironment();
              },
            },
          ],
        ]}
      />
    </>
  );
};
