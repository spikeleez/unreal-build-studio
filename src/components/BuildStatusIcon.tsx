import React from "react";
import { CircleCheck, CircleSlash, CircleX } from "lucide-react";
import type { Translate } from "../app/types";
import { useI18n } from "../i18n";
import type { BuildStatus } from "../types/models";

const STATUS_META: Record<
  BuildStatus,
  { icon: React.FC<{ className?: string }>; className: string; pt: string; en: string }
> = {
  success: { icon: CircleCheck, className: "text-[var(--green)]", pt: "Concluída", en: "Succeeded" },
  failed: { icon: CircleX, className: "text-[var(--red)]", pt: "Falhou", en: "Failed" },
  cancelled: {
    icon: CircleSlash,
    className: "text-[var(--label-secondary)]",
    pt: "Cancelada",
    en: "Cancelled",
  },
};

export function buildStatusLabel(status: BuildStatus, t: Translate): string {
  return t(STATUS_META[status].pt, STATUS_META[status].en);
}

export const BuildStatusIcon: React.FC<{ status: BuildStatus; className?: string }> = ({
  status,
  className = "w-[14px] h-[14px]",
}) => {
  const { t } = useI18n();
  const Icon = STATUS_META[status].icon;
  return (
    <span
      role="img"
      aria-label={buildStatusLabel(status, t)}
      className={`shrink-0 flex items-center ${STATUS_META[status].className}`}
    >
      <Icon className={className} />
    </span>
  );
};
