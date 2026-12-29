import React, { useState } from "react";
import { Trash2 } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildHistoryEntry } from "../../types/models";
import { buildTriggerLabel } from "../../utils/automationLabels";
import { formatBytes } from "../../utils/format";
import { isPluginRun } from "../../utils/pluginPackages";
import { describeSteamResult } from "../../utils/steamBranch";
import { ForgeButton, ForgeConfirmDialog } from "../ForgeUI";
import { BuildLogIssues } from "./BuildLogIssues";
import { useHistoryActions } from "./useHistoryActions";

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <>
    <dt className="text-[11.5px] leading-[16px] text-[var(--label-secondary)]">{label}</dt>
    <dd className="m-0 min-w-0 text-[11.5px] leading-[16px] text-[var(--label-primary)] [overflow-wrap:anywhere]">
      {children}
    </dd>
  </>
);

/** Everything recorded about one run, with what can still be done with it. */
export const HistoryEntryDetails: React.FC<{ entry: BuildHistoryEntry }> = ({ entry }) => {
  const { t, lang } = useI18n();
  const { setHistory, showToast } = useWorkspace();
  const actions = useHistoryActions(entry);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const steam = entry.steamPreview
    ? t("Simulação, nada foi enviado", "Dry run, nothing was uploaded")
    : describeSteamResult(entry, t);
  const commit = [entry.gitBranch, entry.gitCommit.slice(0, 7)].filter(Boolean).join(" @ ");
  const maps = entry.mapsUsed?.map((map) => map.split("/").pop()).join(", ");
  const engine = [
    entry.engineVersion && `UE ${entry.engineVersion}`,
    entry.platform,
    !isPluginRun(entry) && entry.configuration,
    entry.configVariant,
  ]
    .filter(Boolean)
    .join(" · ");

  const deleteEntry = async () => {
    setConfirmingDelete(false);
    try {
      setHistory(await api.deleteHistoryEntry(entry.id));
    } catch (e) {
      showToast(String(e));
    }
  };

  return (
    <div className="px-[14px] pt-[2px] pb-[14px] flex flex-col gap-[12px]">
      {entry.errorMessage && entry.status !== "success" && (
        <p className="m-0 text-[12px] leading-[17px] text-[var(--label-primary)] [overflow-wrap:anywhere]">
          {entry.errorMessage}
        </p>
      )}
      <BuildLogIssues logPath={entry.logFilePath} />
      <dl className="m-0 grid grid-cols-[84px_minmax(0,1fr)] gap-x-[12px] gap-y-[6px]">
        {commit && (
          <Fact label="Commit">
            {commit}
            {entry.gitCommitSubject && (
              <span className="text-[var(--label-secondary)]"> {entry.gitCommitSubject}</span>
            )}
          </Fact>
        )}
        {engine && <Fact label="Unreal">{engine}</Fact>}
        {maps && <Fact label={t("Mapas", "Maps")}>{maps}</Fact>}
        {steam && (
          <Fact label="Steam">
            {steam}
            {entry.steamBuildId && (
              <span className="text-[var(--label-secondary)]"> BuildID {entry.steamBuildId}</span>
            )}
          </Fact>
        )}
        {entry.outputPath && (
          <Fact label={t("Pasta", "Folder")}>
            {entry.outputPath}
            <span className="text-[var(--label-secondary)]">
              {" "}
              {entry.outputSizeBytes > 0
                ? formatBytes(entry.outputSizeBytes, lang)
                : t("já removida do disco", "already removed from disk")}
            </span>
          </Fact>
        )}
        {entry.zipPath && <Fact label="ZIP">{entry.zipPath}</Fact>}
        {entry.copies?.map((copy) => (
          <Fact key={copy.targetId} label={t("Cópia", "Copy")}>
            {copy.path}
          </Fact>
        ))}
        <Fact label={t("Iniciada por", "Started by")}>
          {[entry.author, buildTriggerLabel(entry.trigger, t)].filter(Boolean).join(" · ")}
        </Fact>
      </dl>
      <div className="flex flex-wrap items-center gap-[6px]">
        {actions.map((action) => (
          <ForgeButton key={action.id} size="sm" onClick={action.run}>
            {action.icon}
            {action.label}
          </ForgeButton>
        ))}
        <ForgeButton size="sm" variant="ghost" onClick={() => setConfirmingDelete(true)}>
          <Trash2 className="w-[13px] h-[13px]" />
          {t("Apagar", "Delete")}
        </ForgeButton>
      </div>
      <ForgeConfirmDialog
        open={confirmingDelete}
        title={t("Apagar do histórico?", "Delete from the history?")}
        message={t(
          "O registro e o log somem. Os arquivos da build continuam no disco.",
          "The record and its log are gone. The build files stay on disk."
        )}
        confirmLabel={t("Apagar", "Delete")}
        cancelLabel={t("Cancelar", "Cancel")}
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={() => void deleteEntry()}
      />
    </div>
  );
};
