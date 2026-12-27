import React from "react";
import { ListOrdered, Pause } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { describeQueuedBuild } from "../../utils/queuedBuild";

const LINK_CLASS =
  "shrink-0 rounded-[5px] text-[12px] leading-[16px] font-medium text-[var(--profile-ink)] hover:underline underline-offset-[3px] cursor-pointer";

/** Builds of the project that wait for their turn, or for the user when the queue is paused. */
export const QueueNotice: React.FC<{ profileId: string }> = ({ profileId }) => {
  const { t } = useI18n();
  const { history, buildQueue, showToast } = useWorkspace();
  const { items, paused } = buildQueue.queue;
  const waiting = items.filter((item) => item.status === "pending" && item.profileId === profileId);
  if (waiting.length === 0) return null;

  const report = (action: Promise<void>) =>
    void action.catch((e: unknown) => showToast(String(e)));
  const discard = async () => {
    for (const item of waiting) await buildQueue.remove(item.id);
  };

  const builds = waiting.map((item) => describeQueuedBuild(item, history)).filter(Boolean);

  return (
    <div className="min-w-0 flex flex-wrap items-center gap-x-[10px] gap-y-[4px]" role="status">
      <span
        title={builds.join("\n")}
        className={`min-w-0 flex items-center gap-[6px] text-[12px] leading-[16px] ${
          paused ? "text-[var(--yellow)]" : "text-[var(--label-secondary)]"
        }`}
      >
        {paused ? (
          <Pause className="w-[14px] h-[14px] shrink-0" />
        ) : (
          <ListOrdered className="w-[14px] h-[14px] shrink-0" />
        )}
        <span className="min-w-0 truncate">
          {[paused ? t("Fila pausada", "Queue paused") : t("Na fila", "Queued"), ...builds].join(" · ")}
        </span>
      </span>
      {paused && (
        <button
          type="button"
          className={LINK_CLASS}
          onClick={() => report(buildQueue.setPaused(false))}
        >
          {t("Continuar", "Continue")}
        </button>
      )}
      <button type="button" className={LINK_CLASS} onClick={() => report(discard())}>
        {paused ? t("Descartar", "Discard") : t("Tirar da fila", "Remove from the queue")}
      </button>
    </div>
  );
};
