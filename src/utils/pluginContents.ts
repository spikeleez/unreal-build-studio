import type { Translate } from "../app/types";
import type { PluginContents } from "../types/plugins";

export interface PluginContentsChoice {
  id: PluginContents;
  label: string;
  hint: string;
}

export const DEFAULT_PLUGIN_CONTENTS: PluginContents = "ready_to_use";

export function pluginContentsChoices(t: Translate): PluginContentsChoice[] {
  return [
    {
      id: "ready_to_use",
      label: t("Pronto para usar", "Ready to use"),
      hint: t(
        "Já compilado: quem instalar não precisa compilar nada.",
        "Already compiled: whoever installs it does not have to compile anything."
      ),
    },
    {
      id: "source_only",
      label: t("Só o código-fonte", "Source code only"),
      hint: t(
        "A build serve de teste e o pacote sai sem Binaries e Intermediate, como a Fab pede.",
        "The build is a test and the package goes without Binaries and Intermediate, as Fab asks."
      ),
    },
  ];
}
