import React from "react";
import { useAppControllerContext } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { SurfaceRows, SurfaceToggleRow } from "../surface/ForgeSurface";
import { useSettingsEditor } from "./useSettingsEditor";

export const ParticlesToggle: React.FC = () => {
  const { t } = useI18n();
  const { appearance } = useAppControllerContext();
  const { settings, patchSettings } = useSettingsEditor();
  const motionOff = appearance.resolvedMotionLevel === "off";

  return (
    <SurfaceRows>
      <SurfaceToggleRow
        label={t("Partículas no fundo", "Background particles")}
        hint={
          motionOff
            ? t("Ligue as animações para usar.", "Turn animations on to use it.")
            : t(
                "Seguem o mouse. Clique para espalhar, segure para juntar.",
                "They follow the mouse. Click to scatter, hold to gather."
              )
        }
        checked={settings.ambientParticles !== false && !motionOff}
        disabled={motionOff}
        onChange={(ambientParticles) => void patchSettings({ ambientParticles })}
      />
    </SurfaceRows>
  );
};
