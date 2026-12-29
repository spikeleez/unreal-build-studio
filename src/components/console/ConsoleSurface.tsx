import React, { useDeferredValue, useMemo, useState } from "react";
import { Copy, Download } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { formatLogsAsText } from "../../app/services/exporters";
import { useRunningName } from "../../app/hooks/useProjectName";
import { PANEL_DOCK_QUERY } from "../../app/surfaces/panelLayout";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useElapsedSecs } from "../../hooks/useElapsedSecs";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useI18n } from "../../i18n";
import type { BuildHistoryEntry, LogLineEvent } from "../../types/models";
import { displayVersion, formatDatePtBr, formatDurationSecs } from "../../utils/format";
import { describePipelineStage } from "../../utils/pipelineStages";
import { engineSeriesLabel, isPluginRun } from "../../utils/pluginPackages";
import { BuildStatusIcon } from "../BuildStatusIcon";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeSegmentedControl, type ForgeSegmentedOption } from "../ForgeSegmentedControl";
import { ForgeSearchField } from "../ForgeUI";
import { SteamGuardInline } from "../steam/SteamGuardInline";
import { LogLines } from "./LogLines";
import { useConsoleLog } from "./useConsoleLog";

type LevelFilter = "all" | "error" | "warn";

const MAX_RENDERED_LINES = 3000;

const RunSummary: React.FC<{ title: string; details: string; icon?: React.ReactNode }> = ({
  title,
  details,
  icon,
}) => (
  <div className="min-w-0 flex-1 flex items-center gap-[8px]">
    {icon}
    <span className="min-w-0 truncate text-[12.5px] leading-[17px] text-[var(--label-secondary)]">
      <span className="font-medium text-[var(--label-primary)]">{title}</span>
      {details && ` · ${details}`}
    </span>
  </div>
);

const SavedRunSummary: React.FC<{ entry: BuildHistoryEntry }> = ({ entry }) => {
  const { lang } = useI18n();
  return (
    <RunSummary
      icon={<BuildStatusIcon status={entry.status} />}
      title={entry.profileName}
      details={[
        displayVersion(entry.version),
        isPluginRun(entry) ? engineSeriesLabel(entry.engineVersion) : entry.configuration,
        formatDatePtBr(entry.startedAt, lang),
        formatDurationSecs(entry.durationSecs),
      ]
        .filter(Boolean)
        .join(" · ")}
    />
  );
};

const LiveRunSummary: React.FC = () => {
  const { t } = useI18n();
  const { isRunning, progress, runStartedAt } = useWorkspace();
  const elapsed = useElapsedSecs(runStartedAt);
  const name = useRunningName();
  if (!isRunning) return <span className="flex-1" />;
  return (
    <RunSummary
      title={name ?? "Unreal Build Studio"}
      details={`${describePipelineStage(progress?.stage, t).label} · ${formatDurationSecs(elapsed)}`}
    />
  );
};

/** On a narrow window the console covers the card, and with it the place to type the code. */
const SteamGuardWhileCovered: React.FC = () => {
  const { hubProjects } = useWorkspace();
  const docked = useMediaQuery(PANEL_DOCK_QUERY);
  const project = hubProjects.find((item) => item.isRunning);
  return !docked && project ? <SteamGuardInline project={project} /> : null;
};

function countLevel(lines: readonly LogLineEvent[], level: LogLineEvent["level"]): number {
  return lines.reduce((total, line) => (line.level === level ? total + 1 : total), 0);
}

export const ConsoleSurface: React.FC<SurfaceProps<"console">> = ({ params }) => {
  const { t } = useI18n();
  const { showToast } = useWorkspace();
  const { lines, entry, error } = useConsoleLog(params.historyEntryId);
  const [level, setLevel] = useState<LevelFilter>("all");
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search.trim().toLowerCase());

  const matching = useMemo(
    () =>
      level === "all" && !query
        ? lines
        : lines.filter(
            (line) =>
              (level === "all" || line.level === level) &&
              (!query || line.text.toLowerCase().includes(query))
          ),
    [lines, level, query]
  );
  const visible =
    matching.length > MAX_RENDERED_LINES ? matching.slice(-MAX_RENDERED_LINES) : matching;

  const levels: readonly ForgeSegmentedOption<LevelFilter>[] = [
    { id: "all", label: t("Tudo", "All") },
    { id: "error", label: `${t("Erros", "Errors")} ${countLevel(lines, "error")}` },
    { id: "warn", label: `${t("Avisos", "Warnings")} ${countLevel(lines, "warn")}` },
  ];

  const copyLog = async () => {
    try {
      await navigator.clipboard.writeText(formatLogsAsText(matching));
      showToast(t("Log copiado.", "Log copied."));
    } catch (e) {
      showToast(String(e));
    }
  };

  const exportLog = async () => {
    try {
      const path = await api.pickSavePath(
        t("Salvar log", "Save log"),
        entry ? `build-${entry.buildNumber}-${entry.version}.txt` : "build.txt",
        { name: "TXT", extensions: ["txt"] }
      );
      if (!path) return;
      await api.writeTextFile(path, formatLogsAsText(matching));
      showToast(t(`Log salvo em ${path}`, `Log saved to ${path}`));
    } catch (e) {
      showToast(String(e));
    }
  };

  return (
    <div className="h-full min-h-0 px-[22px] pb-[20px] flex flex-col gap-[12px]">
      <div className="shrink-0 min-h-[30px] flex items-center gap-[10px]">
        {entry ? <SavedRunSummary entry={entry} /> : <LiveRunSummary />}
        <div className="shrink-0 flex items-center">
          <ForgeIconButton
            label={t("Copiar o log", "Copy the log")}
            disabled={matching.length === 0}
            onClick={() => void copyLog()}
          >
            <Copy className="w-[15px] h-[15px]" />
          </ForgeIconButton>
          <ForgeIconButton
            label={t("Salvar o log em um arquivo", "Save the log to a file")}
            disabled={matching.length === 0}
            onClick={() => void exportLog()}
          >
            <Download className="w-[15px] h-[15px]" />
          </ForgeIconButton>
        </div>
      </div>
      <SteamGuardWhileCovered />
      <div className="shrink-0 flex flex-wrap items-center gap-[8px]">
        <ForgeSegmentedControl
          label={t("Mostrar", "Show")}
          options={levels}
          value={level}
          onChange={setLevel}
          className="shrink-0"
        />
        <div className="min-w-[160px] flex-1">
          <ForgeSearchField
            value={search}
            onChange={setSearch}
            placeholder={t("Buscar no log…", "Search the log…")}
          />
        </div>
      </div>
      <LogLines
        lines={visible}
        emptyText={
          error ??
          (lines.length > 0
            ? t("Nada encontrado com esse filtro.", "Nothing matches this filter.")
            : t("Nada por aqui ainda.", "Nothing here yet."))
        }
      />
    </div>
  );
};
