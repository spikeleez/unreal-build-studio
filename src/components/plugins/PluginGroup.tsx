import React from "react";
import { Plus, Puzzle, Trash2 } from "lucide-react";
import { useI18n } from "../../i18n";
import { countOf } from "../../utils/plural";
import { GroupMenuButton } from "../hub/GroupMenuButton";
import { EmptyGroupButton, HubGroupSection } from "../hub/HubGroupSection";
import type { HubPlugin } from "./hubPlugin";
import { PluginCard } from "./PluginCard";

export const PLUGIN_GROUP_KEY = "plugins";

export interface PluginGroupProps {
  plugins: HubPlugin[];
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  onAdd: () => void;
  onRemove: (plugins: HubPlugin[]) => void;
}

/** Plugins stay out of the engine groups, because each one can be packaged for all of them. */
export const PluginGroup: React.FC<PluginGroupProps> = ({
  plugins,
  collapsed,
  onCollapsedChange,
  onAdd,
  onRemove,
}) => {
  const { t } = useI18n();
  const running = plugins.some((plugin) => plugin.isRunning);
  const title = "Plugins";
  const count = countOf(plugins.length, "plugin", "plugins");

  return (
    <HubGroupSection
      icon={<Puzzle className="w-[15px] h-[15px]" />}
      title={title}
      detail={t("Empacotados para a engine que você escolher", "Packaged for the engine you choose")}
      summary={
        collapsed && running ? `${count} · ${t("build em andamento", "build running")}` : count
      }
      collapsed={collapsed}
      onCollapsedChange={onCollapsedChange}
      menu={
        <GroupMenuButton
          label={title}
          groups={[
            [
              {
                id: "add",
                label: t("Adicionar plugin", "Add a plugin"),
                icon: <Plus className="w-[15px] h-[15px]" />,
                onSelect: onAdd,
              },
            ],
            [
              {
                id: "remove",
                label: t("Remover todos do Hub", "Remove all from the Hub"),
                icon: <Trash2 className="w-[15px] h-[15px]" />,
                tone: "danger",
                disabled: running || plugins.length === 0,
                onSelect: () => onRemove(plugins),
              },
            ],
          ]}
        />
      }
    >
      {plugins.map((plugin) => (
        <PluginCard key={plugin.plugin.id} plugin={plugin} onRemove={() => onRemove([plugin])} />
      ))}
      {plugins.length === 0 && (
        <EmptyGroupButton icon={<Plus className="w-[15px] h-[15px]" />} onClick={onAdd}>
          {t("Adicionar plugin", "Add a plugin")}
        </EmptyGroupButton>
      )}
    </HubGroupSection>
  );
};
