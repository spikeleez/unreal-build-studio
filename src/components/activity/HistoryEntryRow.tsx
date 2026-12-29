import React, { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Pin } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useProjectName } from "../../app/hooks/useProjectName";
import { useI18n } from "../../i18n";
import type { BuildHistoryEntry } from "../../types/models";
import { displayVersion, formatDurationSecs } from "../../utils/format";
import { describeOutcome } from "../../utils/runResults";
import { engineSeriesLabel, isPluginRun } from "../../utils/pluginPackages";
import { BuildStatusIcon } from "../BuildStatusIcon";
import { useMotionTokens } from "../motion/MotionPreference";
import { HistoryEntryDetails } from "./HistoryEntryDetails";

export interface HistoryEntryRowProps {
  entry: BuildHistoryEntry;
  open: boolean;
  /** Opened from somewhere else, so it has to come into view. */
  focused: boolean;
  onToggle: () => void;
}

export const HistoryEntryRow: React.FC<HistoryEntryRowProps> = ({
  entry,
  open,
  focused,
  onToggle,
}) => {
  const { t, dateLocale } = useI18n();
  const { profiles } = useWorkspace();
  const projectName = useProjectName();
  const motionTokens = useMotionTokens();
  const rowRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (focused) rowRef.current?.scrollIntoView({ block: "start" });
  }, [focused]);

  const time = new Date(entry.startedAt);
  const project = profiles.find((item) => item.id === entry.profileId) ?? null;
  const details = [
    describeOutcome(entry, project, t),
    displayVersion(entry.version),
    isPluginRun(entry) ? engineSeriesLabel(entry.engineVersion) : entry.configuration,
    entry.gitBranch,
    entry.batch && entry.batch.total > 1 && t(`${entry.batch.index} de ${entry.batch.total}`, `${entry.batch.index} of ${entry.batch.total}`),
    formatDurationSecs(entry.durationSecs).replace(" ", "\u00a0"),
  ].filter(Boolean);

  return (
    <li ref={rowRef} className="scroll-mt-[8px]">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="w-full px-[14px] py-[10px] flex items-start gap-[10px] text-left cursor-pointer hover:bg-[var(--fill-hover)] transition-colors"
      >
        <span className="h-[17px] flex items-center">
          <BuildStatusIcon status={entry.status} />
        </span>
        <span className="min-w-0 flex-1 flex flex-col gap-[2px]">
          <span className="flex items-center gap-[6px] min-w-0">
            <span className="min-w-0 truncate text-[13px] leading-[17px] font-medium text-[var(--label-primary)]">
              {projectName(entry.profileId, entry.profileName)}
            </span>
            {entry.pinned && (
              <Pin
                aria-label={t("Protegida da limpeza", "Kept from cleanup")}
                className="w-[11px] h-[11px] shrink-0 text-[var(--label-secondary)]"
              />
            )}
          </span>
          <span className="min-w-0 text-[11.5px] leading-[15px] text-[var(--label-secondary)] [overflow-wrap:anywhere]">
            {details.join(" · ")}
          </span>
        </span>
        <span className="shrink-0 text-[11.5px] leading-[17px] tabular-nums text-[var(--label-secondary)]">
          {Number.isNaN(time.getTime())
            ? ""
            : time.toLocaleTimeString(dateLocale, { hour: "2-digit", minute: "2-digit" })}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={motionTokens.disclosure}
            className="overflow-hidden"
          >
            <HistoryEntryDetails entry={entry} />
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
};
