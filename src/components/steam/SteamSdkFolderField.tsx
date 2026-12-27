import React from "react";
import { api } from "../../api/tauri";
import { useI18n } from "../../i18n";
import { DraftTextField } from "../DraftTextField";

export interface SteamSdkFolderFieldProps {
  value: string;
  placeholder: string;
  onCommit: (path: string) => void;
}

export const SteamSdkFolderField: React.FC<SteamSdkFolderFieldProps> = ({
  value,
  placeholder,
  onCommit,
}) => {
  const { t } = useI18n();

  const pickFolder = async () => {
    const dir = await api.pickFolder(
      t("Selecionar pasta do Steamworks SDK", "Select the Steamworks SDK folder"),
      value || undefined
    );
    if (dir) onCommit(dir);
  };

  return (
    <DraftTextField
      aria-label={t("Pasta do Steamworks SDK", "Steamworks SDK folder")}
      value={value}
      placeholder={placeholder}
      onCommit={(path) => onCommit(path.trim())}
      actionLabel={t("Procurar…", "Browse…")}
      onAction={() => void pickFolder()}
    />
  );
};
