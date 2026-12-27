import React, { useEffect, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import { useI18n } from "../../i18n";
import type { LogLineEvent } from "../../types/models";
import { ForgeButton } from "../ForgeUI";

const LEVEL_CLASS: Record<LogLineEvent["level"], string> = {
  info: "text-[var(--label-primary)]",
  warn: "text-[var(--yellow)]",
  error: "text-[var(--red)]",
  stage: "text-[var(--profile-ink)]",
  cmd: "text-[var(--profile-ink)]",
  success: "text-[var(--green)]",
};

/** How far from the end still counts as reading the newest lines. */
const FOLLOW_THRESHOLD_PX = 40;

/** Follows the end of the log until the user scrolls up to read something. */
export const LogLines: React.FC<{
  lines: readonly LogLineEvent[];
  emptyText: string;
}> = ({ lines, emptyText }) => {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);

  useEffect(() => {
    const element = scrollRef.current;
    if (following && element) element.scrollTop = element.scrollHeight;
  }, [lines, following]);

  return (
    <div className="relative flex-1 min-h-0">
      <div
        ref={scrollRef}
        tabIndex={0}
        role="log"
        aria-label={t("Log da build", "Build log")}
        onScroll={(e) => {
          const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
          setFollowing(scrollHeight - scrollTop - clientHeight < FOLLOW_THRESHOLD_PX);
        }}
        className="h-full overflow-y-auto overscroll-contain rounded-[13px] border border-[var(--divider)] bg-[var(--surface-code)] px-[14px] py-[12px] outline-none focus-visible:border-[var(--profile-border)]"
      >
        {lines.length === 0 ? (
          <p className="m-0 text-[12px] leading-[17px] text-[var(--label-secondary)]">{emptyText}</p>
        ) : (
          lines.map((line, index) => (
            <div key={index} className="forge-terminal-mono flex gap-[12px] text-[11.5px] leading-[17px]">
              <span className="shrink-0 w-[58px] select-none tabular-nums text-[var(--label-tertiary)]">
                {line.timestamp}
              </span>
              <span
                className={`min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere] ${LEVEL_CLASS[line.level]}`}
              >
                {line.text}
              </span>
            </div>
          ))
        )}
      </div>
      {!following && (
        <div className="absolute bottom-[12px] right-[16px]">
          <ForgeButton size="sm" onClick={() => setFollowing(true)}>
            <ArrowDown className="w-[13px] h-[13px]" />
            {t("Ir para o fim", "Jump to the end")}
          </ForgeButton>
        </div>
      )}
    </div>
  );
};
