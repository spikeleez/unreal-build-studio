import React from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { CircleCheck, CircleSlash, CircleX } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildHistoryEntry, BuildStatus } from "../../types/models";
import { formatRelativePtBr } from "../../utils/format";
import {
  describeMissingDeliveries,
  describeResult,
  findMissingDeliveries,
  findResultToShow,
  isWaitingToGoLive,
  resultsOfSameClick,
} from "../../utils/runResults";
import { describeSteamResult } from "../../utils/steamBranch";
import { useSteamRelease } from "../run/useSteamRelease";
import type { HubProject, ProjectSlotProps } from "./hubProject";

const STATUS_ICON: Record<BuildStatus, { icon: React.ReactNode; className: string }> = {
  success: { icon: <CircleCheck className="w-[14px] h-[14px]" />, className: "text-[var(--green)]" },
  failed: { icon: <CircleX className="w-[14px] h-[14px]" />, className: "text-[var(--red)]" },
  cancelled: {
    icon: <CircleSlash className="w-[14px] h-[14px]" />,
    className: "text-[var(--label-secondary)]",
  },
};

interface StatusAction {
  id: string;
  label: string;
  run: () => void;
}

const LINK_CLASS =
  "shrink-0 rounded-[5px] text-[12px] leading-[16px] font-medium text-[var(--profile-ink)] hover:underline underline-offset-[3px] cursor-pointer";

function useStatusActions(project: HubProject, entry: BuildHistoryEntry): StatusAction[] {
  const { t } = useI18n();
  const { openSurface, retryRun, showToast } = useWorkspace();
  const releaseActions = useSteamRelease(project.profile, entry);

  const retry: StatusAction = {
    id: "retry",
    label: findMissingDeliveries(entry, project.profile).length
      ? t("Enviar de novo", "Upload again")
      : t("Tentar de novo", "Try again"),
    run: () => void retryRun(project.profile, entry),
  };
  if (entry.status === "failed") {
    return [
      retry,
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

  const status = STATUS_ICON[entry.status];
  const statusLabel: Record<BuildStatus, string> = {
    success: t("Concluída", "Succeeded"),
    failed: t("Falhou", "Failed"),
    cancelled: t("Cancelada", "Cancelled"),
  };
  const missing = findMissingDeliveries(entry, project.profile);
  const failure =
    entry.status === "failed" && missing.length > 0
      ? describeMissingDeliveries(missing, t)
      : entry.status !== "success" && statusLabel[entry.status];
  const failures = results.filter((result) => result.status === "failed").length;
  const outcome =
    results.length > 1 && failures > 0
      ? t(`${failures} de ${results.length} falhou`, `${failures} of ${results.length} failed`)
      : failure;
  const builds = entry.status === "success" ? results : [entry];
  const details = [
    outcome,
    entry.version && `v${entry.version}`,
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
        <span className={`shrink-0 ${status.className}`} aria-label={statusLabel[entry.status]}>
          {status.icon}
        </span>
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
