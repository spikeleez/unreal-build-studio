import React from "react";
import { useI18n } from "../../i18n";
import type { BuildConfiguration, UnrealTargetInfo } from "../../types/models";
import { ForgeSelect, ForgeTextField } from "../ForgeUI";
import { SurfaceDisclosure, SurfaceRow, SurfaceToggleRow } from "../surface/ForgeSurface";
import type { UnrealConfigSectionProps } from "./UnrealArgumentsSection";

const SERVER_PLATFORMS = ["Linux", "Win64"] as const;
const SERVER_CONFIGURATIONS: readonly BuildConfiguration[] = ["Shipping", "Development", "Test"];

export const DedicatedServerSection: React.FC<
  UnrealConfigSectionProps & { targets: UnrealTargetInfo[] }
> = ({ config, onPatch, targets }) => {
  const { t } = useI18n();
  const labels = {
    platform: t("Plataforma", "Platform"),
    configuration: t("Configuração", "Configuration"),
  };

  return (
    <SurfaceDisclosure
      id="unreal_server"
      title={t("Servidor dedicado", "Dedicated server")}
      summary={
        config.buildServerAlso
          ? `${config.serverPlatform} · ${config.serverConfiguration}`
          : t("Não compila", "Not built")
      }
      flush
    >
      <SurfaceToggleRow
        label={t("Compilar o servidor junto", "Build the server too")}
        checked={config.buildServerAlso}
        onChange={(v) => onPatch({ buildServerAlso: v })}
      />
      {config.buildServerAlso && (
        <>
          <SurfaceRow label={labels.platform}>
            <ForgeSelect
              aria-label={labels.platform}
              value={config.serverPlatform}
              onChange={(e) => onPatch({ serverPlatform: e.target.value })}
            >
              {SERVER_PLATFORMS.map((platform) => (
                <option key={platform} value={platform}>
                  {platform}
                </option>
              ))}
            </ForgeSelect>
          </SurfaceRow>
          <SurfaceRow label={labels.configuration}>
            <ForgeSelect
              aria-label={labels.configuration}
              value={config.serverConfiguration}
              onChange={(e) =>
                onPatch({ serverConfiguration: e.target.value as BuildConfiguration })
              }
            >
              {SERVER_CONFIGURATIONS.map((configuration) => (
                <option key={configuration} value={configuration}>
                  {configuration}
                </option>
              ))}
            </ForgeSelect>
          </SurfaceRow>
          <SurfaceRow label="Target">
            {targets.length > 0 ? (
              <ForgeSelect
                aria-label="Target"
                value={config.serverTargetName || targets[0].name}
                onChange={(e) => onPatch({ serverTargetName: e.target.value })}
              >
                {targets.map((target) => (
                  <option key={target.name} value={target.name}>
                    {target.name}
                  </option>
                ))}
              </ForgeSelect>
            ) : (
              <ForgeTextField
                aria-label="Target"
                value={config.serverTargetName}
                onChange={(e) => onPatch({ serverTargetName: e.target.value })}
                placeholder="GameServer"
              />
            )}
          </SurfaceRow>
        </>
      )}
    </SurfaceDisclosure>
  );
};
