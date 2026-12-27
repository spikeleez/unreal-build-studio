import React from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { CircleCheck, CircleSlash, CircleX } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildHistoryEntry, BuildStatus } from "../../types/models";
import { formatRelativePtBr } from "../../utils/format";
import type { ProjectSlotProps } from "./hubProject";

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

function useStatusActions(project: ProjectSlotProps["project"], entry: BuildHistoryEntry | null): StatusAction[] {
  const { t } = useI18n();
  const { openSurface, retryRun, isRunning, showToast } = useWorkspace();
  if (!entry) return [];

  if (entry.status === "failed") {
    return [
      {
        id: "log",
        label: t("Ver log", "View log"),
        run: () => openSurface("console", { params: { historyEntryId: entry.id } }),
      },
      ...(isRunning
        ? []
        : [
            {
              id: "retry",
              label: t("Tentar de novo", "Try again"),
              run: () => void retryRun(project.profile, entry),
            },
          ]),
    ];
  }

  const actions: StatusAction[] = [];
  const driveLink = entry.cloudUploads?.find((upload) => upload.webViewLink)?.webViewLink;
  if (driveLink) {
    actions.push({ id: "drive", label: "Drive", run: () => void openUrl(driveLink) });
  }
  if (entry.status === "success" && entry.outputPath) {
    actions.push({
      id: "folder",
      label: t("Abrir pasta", "Open folder"),
      run: () =>
        void api.openFolderInExplorer(entry.outputPath).catch((e) => showToast(String(e))),
    });
  }
  return actions;
}

/** Result of the last build and what is worth doing with it. */
export const ProjectStatusLine: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t, lang } = useI18n();
  const { openSurface } = useWorkspace();
  const entry = project.lastBuild;
  const actions = useStatusActions(project, entry);

  if (!entry) {
    return (
      <span className="text-[12px] leading-[16px] text-[var(--label-secondary)]">
        {t("Nenhuma build ainda", "No builds yet")}
      </span>
    );
  }

  const status = STATUS_ICON[entry.status];
  const statusLabel: Record<BuildStatus, string> = {
    success: t("Concluída", "Succeeded"),
    failed: t("Falhou", "Failed"),
    cancelled: t("Cancelada", "Cancelled"),
  };
  const details = [
    entry.version && `v${entry.version}`,
    entry.configuration,
    entry.steamUploaded &&
      (entry.steamBranch ? t(`Steam em ${entry.steamBranch}`, `Steam on ${entry.steamBranch}`) : "Steam"),
    formatRelativePtBr(entry.finishedAt, lang),
  ].filter(Boolean);

  return (
    <div className="min-w-0 flex items-center gap-[10px]">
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
        <span className="min-w-0 truncate">
          {entry.status !== "success" && `${statusLabel[entry.status]} · `}
          {details.join(" · ")}
        </span>
      </button>
      {actions.map((action) => (
        <button key={action.id} type="button" onClick={action.run} className={LINK_CLASS}>
          {action.label}
        </button>
      ))}
    </div>
  );
};
