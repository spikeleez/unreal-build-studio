import React, { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  FolderOpen,
  ListChecks,
  MoreHorizontal,
  Plus,
  RefreshCw,
  ScanSearch,
  Trash2,
} from "lucide-react";
import { useI18n } from "../../i18n";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeMenu } from "../ForgeMenu";

export interface EngineMenuProps {
  label: string;
  hasProjects: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onAddGame: () => void;
  onOpenFolder: () => void;
  onMove: (delta: -1 | 1) => void;
  onReload: () => void;
  onSelectMany: () => void;
  onAudit: () => void;
  onRemove: () => void;
}

export const EngineMenu: React.FC<EngineMenuProps> = ({
  label,
  hasProjects,
  canMoveUp,
  canMoveDown,
  onAddGame,
  onOpenFolder,
  onMove,
  onReload,
  onSelectMany,
  onAudit,
  onRemove,
}) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <ForgeIconButton
        ref={buttonRef}
        label={t(`Opções da ${label}`, `${label} options`)}
        active={open}
        ariaHasPopup="menu"
        onClick={() => setOpen((prev) => !prev)}
      >
        <MoreHorizontal className="w-[16px] h-[16px]" />
      </ForgeIconButton>
      <ForgeMenu
        open={open}
        anchorRef={buttonRef}
        onClose={() => setOpen(false)}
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
            {
              id: "reload",
              label: t("Recarregar", "Reload"),
              icon: <RefreshCw className="w-[15px] h-[15px]" />,
              onSelect: onReload,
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
              id: "select",
              label: t("Selecionar vários projetos", "Select several projects"),
              icon: <ListChecks className="w-[15px] h-[15px]" />,
              disabled: !hasProjects,
              onSelect: onSelectMany,
            },
            {
              id: "audit",
              label: t("Verificar projetos", "Check projects"),
              icon: <ScanSearch className="w-[15px] h-[15px]" />,
              disabled: !hasProjects,
              onSelect: onAudit,
            },
          ],
          [
            {
              id: "remove",
              label: t("Remover do Hub", "Remove from the Hub"),
              icon: <Trash2 className="w-[15px] h-[15px]" />,
              tone: "danger",
              onSelect: onRemove,
            },
          ],
        ]}
      />
    </>
  );
};
