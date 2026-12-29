import React from "react";
import { useI18n } from "../../i18n";

export type TrayStatus = "ready" | "running" | "failed";

const STATUS_CLASSES: Record<TrayStatus, { dot: string; text: string }> = {
  ready: { dot: "bg-[var(--green)]", text: "text-[var(--green)]" },
  running: { dot: "bg-[var(--label-secondary)]", text: "text-[var(--label-secondary)]" },
  failed: { dot: "bg-[var(--red)]", text: "text-[var(--red)]" },
};

export const TrayStatusBadge: React.FC<{ status: TrayStatus }> = ({ status }) => {
  const { t } = useI18n();
  const label =
    status === "running"
      ? t("Executando", "Running")
      : status === "failed"
      ? t("Falhou", "Failed")
      : t("Pronto", "Ready");
  const classes = STATUS_CLASSES[status];

  return (
    <span
      className={`inline-flex items-center gap-[5px] text-[11px] leading-[14px] font-semibold shrink-0 ${classes.text}`}
    >
      <span className={`w-[6px] h-[6px] rounded-full ${classes.dot}`} />
      {label}
    </span>
  );
};
