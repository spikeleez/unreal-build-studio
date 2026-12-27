import React from "react";
import { useI18n } from "../../i18n";
import type { UnrealBuildConfig } from "../../types/models";
import { SurfaceDisclosure, SurfaceToggleRow } from "../surface/ForgeSurface";
import { countCustomFlags, type UnrealFlagGroup } from "./unrealFlags";

export interface UnrealFlagSectionProps {
  group: UnrealFlagGroup;
  config: UnrealBuildConfig;
  onPatch: (partial: Partial<UnrealBuildConfig>) => void;
  /** Rows of the same subject that are not on/off options. */
  children?: React.ReactNode;
}

export const UnrealFlagSection: React.FC<UnrealFlagSectionProps> = ({
  group,
  config,
  onPatch,
  children,
}) => {
  const { t } = useI18n();
  const custom = countCustomFlags(config, group);

  return (
    <SurfaceDisclosure
      id={`unreal_${group.id}`}
      title={t(group.title.pt, group.title.en)}
      summary={
        custom === 0
          ? t("Recomendado", "Recommended")
          : custom === 1
            ? t("1 opção alterada", "1 option changed")
            : t(`${custom} opções alteradas`, `${custom} options changed`)
      }
      flush
    >
      {children}
      {group.flags.map((flag) => {
        const checked = config[flag.key];
        return (
          <SurfaceToggleRow
            key={flag.key}
            label={t(flag.label.pt, flag.label.en)}
            hint={
              checked && flag.warning ? (
                <span className="text-[var(--yellow)]">{t(flag.warning.pt, flag.warning.en)}</span>
              ) : (
                <span className="font-mono-code text-[11px]">{flag.argument}</span>
              )
            }
            checked={checked}
            onChange={(next) => onPatch({ [flag.key]: next })}
          />
        );
      })}
    </SurfaceDisclosure>
  );
};
