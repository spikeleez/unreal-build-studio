import React from "react";
import { AppearanceView } from "../../views/AppearanceView";
import { useAppControllerContext, useWorkspace } from "../AppControllerContext";

export const AppearanceScreen: React.FC = () => {
  const { aura, actions } = useAppControllerContext();
  const { changeTheme, setScreen, settings, theme } = useWorkspace();

  return (
    <AppearanceView
      theme={theme}
      appAccent={settings.appAccent ?? "mint"}
      particlesEnabled={settings.ambientParticles !== false}
      sidebarMode={settings.sidebarMode ?? "expanded"}
      auraState={aura.state}
      previewAuraState={aura.previewState}
      onChangeTheme={(nextTheme, e) => void changeTheme(nextTheme, e)}
      onChangeAppAccent={(accent, e) => void actions.changeAppAccent(accent, e)}
      onToggleParticles={(enabled) =>
        void actions.saveSettingsNow({ ...settings, ambientParticles: enabled })
      }
      onChangeSidebarMode={(mode) => {
        if ((settings.sidebarMode ?? "expanded") === mode) return;
        void actions.saveSettingsNow({ ...settings, sidebarMode: mode });
      }}
      onSetPreviewAuraState={aura.setPreviewState}
      onNavigate={setScreen}
    />
  );
};
