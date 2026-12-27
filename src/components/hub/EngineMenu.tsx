import React from "react";
import { ArrowDown, ArrowUp, FolderOpen, Plus, Trash2 } from "lucide-react";
import { useI18n } from "../../i18n";
import { GroupMenuButton } from "./GroupMenuButton";

export interface EngineMenuProps {
  label: string;
  isRunning: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onAddGame: () => void;
  onOpenFolder: () => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}

export const EngineMenu: React.FC<EngineMenuProps> = ({
  label,
  isRunning,
  canMoveUp,
  canMoveDown,
  onAddGame,
  onOpenFolder,
  onMove,
  onRemove,
}) => {
  const { t } = useI18n();
  return (
    <GroupMenuButton
      label={label}
      groups={[
        [
          {
            id: "add",
            label: t("Adicionar jogo", "Add a game"),
            icon: <Plus className="w-[15px] h-[15px]" />,
            onSelect: onAddGame,
          },
          {
            id: "folder",
            label: t("Abrir pasta da engine", "Open engine folder"),
            icon: <FolderOpen className="w-[15px] h-[15px]" />,
            onSelect: onOpenFolder,
          },
        ],
        [
          {
            id: "up",
            label: t("Mover para cima", "Move up"),
            icon: <ArrowUp className="w-[15px] h-[15px]" />,
            disabled: !canMoveUp,
            onSelect: () => onMove(-1),
          },
          {
            id: "down",
            label: t("Mover para baixo", "Move down"),
            icon: <ArrowDown className="w-[15px] h-[15px]" />,
            disabled: !canMoveDown,
            onSelect: () => onMove(1),
          },
        ],
        [
          {
            id: "remove",
            label: t("Remover do Hub", "Remove from the Hub"),
            icon: <Trash2 className="w-[15px] h-[15px]" />,
            tone: "danger",
            disabled: isRunning,
            onSelect: onRemove,
          },
        ],
      ]}
    />
  );
};
