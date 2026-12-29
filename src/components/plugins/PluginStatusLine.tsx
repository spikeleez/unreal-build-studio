import React from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildHistoryEntry } from "../../types/models";
import { formatRelativePtBr } from "../../utils/format";
import { getParentDir } from "../../utils/paths";
import { engineSeriesLabel } from "../../utils/pluginPackages";
import {
  buildStatusLabel,
  findResultToShow,
  resultsOfSameClick,
} from "../../utils/runResults";
import { BuildStatusIcon } from "../BuildStatusIcon";
import { StatusLinkButton } from "../hub/StatusLinkButton";
import type { PluginSlotProps } from "./hubPlugin";

const LastPackage: React.FC<{ last: BuildHistoryEntry }> = ({ last }) => {
  const { t, lang } = useI18n();
  const { history, openSurface, retryRun, showToast } = useWorkspace();
  const results = resultsOfSameClick(history, last);
  const entry = findResultToShow(results);
  const succeeded = entry.status === "success";
  const failures = results.filter((result) => result.status === "failed").length;

  const engineDir = getParentDir(entry.outputPath);
  const folder = results.length > 1 ? getParentDir(engineDir) : entry.outputPath;

  const outcome =
    results.length > 1 && failures > 0
      ? t(`${failures} de ${results.length} falhou`, `${failures} of ${results.length} failed`)
      : buildStatusLabel(entry.status, t);
  const engines = (succeeded ? results : [entry])
    .map((result) => engineSeriesLabel(result.engineVersion))
    .join(", ");
  const details = [
    succeeded ? entry.version : outcome,
    engines,
    formatRelativePtBr(entry.finishedAt, lang),
  ].filter(Boolean);

  return (
    <div className="min-w-0 flex flex-wrap items-center gap-x-[10px] gap-y-[4px]">
      <button
        type="button"
        onClick={() =>
          openSurface("activity", {
            params: { profileId: entry.profileId, historyEntryId: entry.id },
          })
        }
        title={entry.errorMessage || t("Ver detalhes do pacote", "View package details")}
        className="min-w-0 rounded-[6px] flex items-center gap-[6px] text-[12px] leading-[16px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] cursor-pointer transition-colors"
      >
        <BuildStatusIcon status={entry.status} />
        <span className="min-w-0 truncate">{details.join(" · ")}</span>
      </button>
      {succeeded ? (
        <StatusLinkButton
          onClick={() =>
            void api.openFolderInExplorer(folder).catch((e) => showToast(String(e)))
          }
        >
          {t("Abrir pasta", "Open folder")}
        </StatusLinkButton>
      ) : (
        <StatusLinkButton onClick={() => void retryRun(entry)}>
          {t("Tentar de novo", "Try again")}
        </StatusLinkButton>
      )}
      {entry.status === "failed" && (
        <StatusLinkButton
          onClick={() => openSurface("console", { params: { historyEntryId: entry.id } })}
        >
          {t("Ver log", "View log")}
        </StatusLinkButton>
      )}
    </div>
  );
};

/** Result of the last package and what is worth doing with it. */
export const PluginStatusLine: React.FC<PluginSlotProps> = ({ plugin }) => {
  const { t } = useI18n();
  if (plugin.isMissing) {
    return (
      <span className="text-[12px] leading-[16px] text-[var(--yellow)]">
        {t("O .uplugin não está mais nesta pasta", "The .uplugin is no longer in this folder")}
      </span>
    );
  }
  if (plugin.lastRun) return <LastPackage last={plugin.lastRun} />;
  return (
    <span className="text-[12px] leading-[16px] text-[var(--label-secondary)]">
      {t("Nenhum pacote ainda", "No packages yet")}
    </span>
  );
};
