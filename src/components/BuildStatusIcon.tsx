import React from "react";
import { CircleCheck, CircleSlash, CircleX } from "lucide-react";
import { useI18n } from "../i18n";
import type { BuildStatus } from "../types/models";
import { buildStatusLabel } from "../utils/runResults";

const STATUS_ICON: Record<
  BuildStatus,
  { icon: React.FC<{ className?: string }>; className: string }
> = {
  success: { icon: CircleCheck, className: "text-[var(--green)]" },
  failed: { icon: CircleX, className: "text-[var(--red)]" },
  cancelled: { icon: CircleSlash, className: "text-[var(--label-secondary)]" },
};

export const BuildStatusIcon: React.FC<{ status: BuildStatus; className?: string }> = ({
  status,
  className = "w-[14px] h-[14px]",
}) => {
  const { t } = useI18n();
  const { icon: Icon, className: tone } = STATUS_ICON[status];
  return (
    <span
      role="img"
      aria-label={buildStatusLabel(status, t)}
      className={`shrink-0 flex items-center ${tone}`}
    >
      <Icon className={className} />
    </span>
  );
};
