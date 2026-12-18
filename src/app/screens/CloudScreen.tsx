import React from "react";
import { CloudStorageView } from "../../views/CloudStorageView";
import { useWorkspace } from "../AppControllerContext";

export const CloudScreen: React.FC = () => {
  const { setSettings, settings, showToast } = useWorkspace();

  return (
    <CloudStorageView
      settings={settings}
      onSettingsUpdated={(next) => setSettings(next)}
      onShowToast={showToast}
    />
  );
};
