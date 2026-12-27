import React from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildHistoryEntry } from "../../types/models";
import { displayVersion, formatRelativePtBr } from "../../utils/format";
import {
  describeOutcome,
  describeResult,
  findMissingDeliveries,
  findResultToShow,
  isWaitingToGoLive,
  resultsOfSameClick,
} from "../../utils/runResults";
import { describeSteamResult } from "../../utils/steamBranch";
import { BuildStatusIcon } from "../BuildStatusIcon";
import { useSteamRelease } from "../run/useSteamRelease";
import type { HubProject, ProjectSlotProps } from "./hubProject";

interface StatusAction {
  id: string;
  label: string;
  run: () => void;
}

const LINK_CLASS =
  "shrink-0 rounded-[5px] text-[12px] leading-[16px] font-medium text-[var(--profile-ink)] hover:underline underline-offset-[3px] cursor-pointer";

function useStatusActions(project: HubProject, entry: BuildHistoryEntry): StatusAction[] {
  const { t } = useI18n();
  const { openSurface, retryRun, showToast, steamSessions } = useWorkspace();
  const releaseActions = useSteamRelease(entry);

  const missing = findMissingDeliveries(entry, project.profile);
  const retry: StatusAction = {
    id: "retry",
    label: missing.length
      ? t("Enviar de novo", "Upload again")
      : t("Tentar de novo", "Try again"),
    run: () => void retryRun(project.profile, entry),
  };
  if (entry.status === "failed") {
    const session = steamSessions.statusOf(project.profile.id);
    const needsSteamSignIn =
      missing.includes("steam") && session !== null && session.state !== "connected";
    const next: StatusAction = needsSteamSignIn
      ? {
          id: "connect",
          label: t("Conectar Steam", "Connect Steam"),
          run: () => openSurface("steam", { profileId: project.profile.id }),
        }
      : retry;
    return [
      next,
      {
        id: "log",
        label: t("Ver log", "View log"),
        run: () => openSurface("console", { params: { historyEntryId: entry.id } }),
      },
    ];
  }
  if (entry.status === "cancelled") return [retry];
  if (isWaitingToGoLive(entry)) return releaseActions;

  const actions: StatusAction[] = [];
  const driveLink = entry.cloudUploads?.find((upload) => upload.webViewLink)?.webViewLink;
  if (driveLink) {
    actions.push({ id: "drive", label: "Drive", run: () => void openUrl(driveLink) });
  }
  if (entry.outputPath) {
    actions.push({
      id: "folder",
      label: t("Abrir pasta", "Open folder"),
      run: () =>
        void api.openFolderInExplorer(entry.outputPath).catch((e) => showToast(String(e))),
    });
  }
  return actions;
}

const LastResult: React.FC<ProjectSlotProps & { last: BuildHistoryEntry }> = ({ project, last }) => {
  const { t, lang } = useI18n();
  const { history, openSurface } = useWorkspace();
  const results = resultsOfSameClick(history, last);
  const entry = findResultToShow(results);
  const actions = useStatusActions(project, entry);

  const failures = results.filter((result) => result.status === "failed").length;
  const outcome =
    results.length > 1 && failures > 0
      ? t(`${failures} de ${results.length} falhou`, `${failures} of ${results.length} failed`)
      : describeOutcome(entry, project.profile, t);
  const builds = entry.status === "success" ? results : [entry];
  const details = [
    outcome,
    displayVersion(entry.version),
    ...builds.map(describeResult),
    isWaitingToGoLive(entry) && describeSteamResult(entry, t),
    formatRelativePtBr(entry.finishedAt, lang),
  ].filter(Boolean);

  return (
    <div className="min-w-0 flex flex-wrap items-center gap-x-[10px] gap-y-[4px]">
      <button
        type="button"
        onClick={() =>
          openSurface("activity", {
            params: { profileId: project.profile.id, historyEntryId: entry.id },
          })
        }
        title={
          entry.status === "failed" && entry.errorMessage
            ? entry.errorMessage
            : t("Ver detalhes da build", "View build details")
        }
        className="min-w-0 rounded-[6px] flex items-center gap-[6px] text-[12px] leading-[16px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] cursor-pointer transition-colors"
      >
        <BuildStatusIcon status={entry.status} />
        <span className="min-w-0 truncate">{details.join(" · ")}</span>
      </button>
      {actions.map((action) => (
        <button key={action.id} type="button" onClick={action.run} className={LINK_CLASS}>
          {action.label}
        </button>
      ))}
    </div>
  );
};

/** Result of the last build and what is worth doing with it. */
export const ProjectStatusLine: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  if (project.lastBuild) return <LastResult project={project} last={project.lastBuild} />;
  return (
    <span className="text-[12px] leading-[16px] text-[var(--label-secondary)]">
      {t("Nenhuma build ainda", "No builds yet")}
    </span>
  );
};
