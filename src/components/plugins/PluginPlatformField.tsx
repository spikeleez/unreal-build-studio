import React from "react";
import { useI18n } from "../../i18n";
import type { EngineInstallation } from "../../types/models";
import { platformLabel } from "../../utils/buildSteps";
import { engineTitle } from "../../utils/format";
import { missingPlatforms, PLUGIN_PLATFORMS } from "../../utils/pluginPackages";
import { PlatformBrandIcon } from "../BrandIcons";
import { ForgeFieldLabel } from "../ForgeUI";
import { MultiChoicePills } from "../run/ChoicePills";

/** Game platforms of the package, with a warning about the engines that cannot compile them. */
export const PluginPlatformField: React.FC<{
  platforms: readonly string[];
  engines: readonly EngineInstallation[];
  onChange: (platforms: string[]) => void;
}> = ({ platforms, engines, onChange }) => {
  const { t } = useI18n();
  const label = t("Plataformas do jogo", "Game platforms");
  const missing = missingPlatforms(engines, platforms);

  const describeHint = (): string => {
    if (platforms.length === 0) {
      return t(
        "Sem plataforma, o plugin só funciona dentro do editor.",
        "Without a platform, the plugin only works inside the editor."
      );
    }
    if (missing.length === 0) {
      return t("O editor do Windows vai sempre junto.", "The Windows editor is always included.");
    }
    return missing
      .map(({ engine, platforms: absent }) => {
        const names = absent.map(platformLabel).join(", ");
        return t(
          `${engineTitle(engine)} sai sem ${names}: não está instalado nessa engine.`,
          `${engineTitle(engine)} goes without ${names}: it is not installed in that engine.`
        );
      })
      .join(" ");
  };

  return (
    <ForgeFieldLabel label={label} hint={describeHint()}>
      <MultiChoicePills
        label={label}
        values={platforms}
        onChange={onChange}
        options={PLUGIN_PLATFORMS.map((id) => ({
          id,
          label: platformLabel(id),
          icon: <PlatformBrandIcon platform={id} className="w-[13px] h-[13px]" />,
        }))}
      />
    </ForgeFieldLabel>
  );
};
