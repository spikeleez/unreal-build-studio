import React from "react";
import { useI18n } from "../../i18n";
import type { BuildAction, BuildConfiguration } from "../../types/models";
import { ALL_BUILD_CONFIGURATIONS } from "../../utils/buildConfigurations";
import {
  platformLabel,
  platformsFor,
  type BuildStepChange,
  type ResolvedBuildStep,
} from "../../utils/buildSteps";
import { PlatformBrandIcon } from "../BrandIcons";
import { ForgeFieldLabel } from "../ForgeUI";
import { ChoicePills } from "./ChoicePills";

export interface StepFieldsProps {
  step: ResolvedBuildStep;
  onChange: (change: BuildStepChange) => void;
}

function platformOptions(action: BuildAction, current: string): string[] {
  const platforms = platformsFor(action);
  return platforms.includes(current) || action !== "build" ? [...platforms] : [...platforms, current];
}

/** What a step builds. */
export const BuildTargetFields: React.FC<StepFieldsProps> = ({ step, onChange }) => {
  const { t } = useI18n();
  const platformText = t("Plataforma", "Platform");
  const configurationText = t("Configuração", "Configuration");

  return (
    <>
      <ForgeFieldLabel label={platformText}>
        <ChoicePills
          label={platformText}
          value={step.platform}
          onChange={(platform) => onChange({ platform })}
          options={platformOptions(step.action, step.platform).map((platform) => ({
            id: platform,
            label: platformLabel(platform),
            icon: <PlatformBrandIcon platform={platform} className="w-[13px] h-[13px]" />,
          }))}
        />
      </ForgeFieldLabel>
      <ForgeFieldLabel label={configurationText}>
        <ChoicePills<BuildConfiguration>
          label={configurationText}
          value={step.configuration}
          onChange={(configuration) => onChange({ configuration })}
          options={ALL_BUILD_CONFIGURATIONS.map((id) => ({ id, label: id }))}
        />
      </ForgeFieldLabel>
    </>
  );
};
