import React from "react";
import { useI18n } from "../../i18n";
import type { PluginContents } from "../../types/plugins";
import { pluginContentsChoices } from "../../utils/pluginContents";
import { ForgeSegmentedControl } from "../ForgeSegmentedControl";
import { ForgeFieldLabel } from "../ForgeUI";

/** Whether the package goes compiled or only with the source code. */
export const PluginContentsField: React.FC<{
  value: PluginContents;
  onChange: (contents: PluginContents) => void;
}> = ({ value, onChange }) => {
  const { t } = useI18n();
  const choices = pluginContentsChoices(t);
  const label = t("Conteúdo do pacote", "Package contents");
  return (
    <ForgeFieldLabel label={label} hint={choices.find((choice) => choice.id === value)?.hint}>
      <ForgeSegmentedControl label={label} options={choices} value={value} onChange={onChange} />
    </ForgeFieldLabel>
  );
};
