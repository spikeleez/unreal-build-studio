import React from "react";
import { ScanSearch, Trash2 } from "lucide-react";
import { useI18n } from "../../i18n";
import { GroupMenuButton } from "./GroupMenuButton";

export const NoEngineMenu: React.FC<{
  label: string;
  isRunning: boolean;
  onAudit: () => void;
  onRemoveAll: () => void;
}> = ({ label, isRunning, onAudit, onRemoveAll }) => {
  const { t } = useI18n();
  return (
    <GroupMenuButton
      label={label}
      groups={[
        [
          {
            id: "audit",
            label: t("Verificar projetos", "Check projects"),
            icon: <ScanSearch className="w-[15px] h-[15px]" />,
            onSelect: onAudit,
          },
        ],
        [
          {
            id: "remove",
            label: t("Remover todos do Hub", "Remove all from the Hub"),
            icon: <Trash2 className="w-[15px] h-[15px]" />,
            tone: "danger",
            disabled: isRunning,
            onSelect: onRemoveAll,
          },
        ],
      ]}
    />
  );
};
