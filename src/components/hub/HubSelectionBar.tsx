import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Trash2 } from "lucide-react";
import { useEscapeLayer } from "../../hooks/useEscapeLayer";
import { useI18n } from "../../i18n";
import { countOf } from "../../utils/plural";
import { ForgeButton } from "../ForgeUI";
import { useMotionTokens } from "../motion/MotionPreference";
import type { HubPlugin } from "../plugins/hubPlugin";
import type { HubGroup } from "./hubGroups";
import type { HubDialog } from "./useHubDialogs";
import type { HubSelection } from "./useHubSelection";

export const HubSelectionBar: React.FC<{
  groups: readonly HubGroup[];
  plugins: readonly HubPlugin[];
  selection: HubSelection;
  openDialog: (dialog: HubDialog) => void;
}> = ({ groups, plugins, selection, openDialog }) => {
  const { t } = useI18n();
  const motionTokens = useMotionTokens();
  useEscapeLayer(selection.active, selection.stop);

  const projects = groups.flatMap((group) => group.projects).filter(selection.hasProject);
  const engines = groups
    .filter(selection.hasEngine)
    .flatMap((group) => (group.engine ? [group.engine] : []));
  const chosenPlugins = plugins.filter(selection.hasPlugin);
  const nothingSelected =
    projects.length === 0 && engines.length === 0 && chosenPlugins.length === 0;
  const summary = [
    engines.length > 0 && countOf(engines.length, "engine", "engines"),
    projects.length > 0 &&
      t(
        countOf(projects.length, "projeto", "projetos"),
        countOf(projects.length, "project", "projects")
      ),
    chosenPlugins.length > 0 && countOf(chosenPlugins.length, "plugin", "plugins"),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <AnimatePresence>
      {selection.active && (
        <motion.div
          {...motionTokens.toast}
          className="sticky bottom-[16px] z-20 self-center max-w-full rounded-[14px] border border-[var(--popover-border)] bg-[var(--surface-popover)] shadow-[var(--shadow-popover)] pl-[16px] pr-[8px] py-[8px] flex flex-wrap items-center justify-end gap-[8px]"
        >
          <span
            aria-live="polite"
            className="mr-[4px] text-[12.5px] leading-[16px] tabular-nums text-[var(--label-primary)]"
          >
            {summary || t("Escolha o que remover", "Choose what to remove")}
          </span>
          <ForgeButton
            size="sm"
            variant="ghost"
            onClick={() => selection.toggleAll(groups, plugins, nothingSelected)}
          >
            {nothingSelected ? t("Selecionar tudo", "Select everything") : t("Limpar", "Clear")}
          </ForgeButton>
          <ForgeButton size="sm" variant="ghost" onClick={selection.stop}>
            {t("Cancelar", "Cancel")}
          </ForgeButton>
          <ForgeButton
            size="sm"
            variant="danger"
            disabled={nothingSelected}
            onClick={() =>
              openDialog({
                kind: "remove",
                profiles: projects.map((p) => p.profile),
                engines,
                plugins: chosenPlugins,
              })
            }
          >
            <Trash2 className="w-[13px] h-[13px]" />
            {t("Remover", "Remove")}
          </ForgeButton>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
