import React from "react";

export type TitleBarButtonTone = "default" | "success";

const TONE_CLASS: Record<TitleBarButtonTone, string> = {
  default:
    "text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)]",
  success: "bg-[var(--success-fill)] text-[var(--on-action)] hover:bg-[var(--success-fill-hover)]",
};

export const TitleBarButton: React.FC<{
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  tone?: TitleBarButtonTone;
  badge?: number;
  onClick: () => void;
  ref?: React.Ref<HTMLButtonElement>;
}> = ({ label, icon, active = false, tone = "default", badge = 0, onClick, ref }) => (
  <button
    ref={ref}
    type="button"
    title={label}
    aria-label={label}
    aria-pressed={active}
    onClick={onClick}
    className={`h-[30px] rounded-[9px] px-[10px] flex items-center gap-[7px] text-[12.5px] leading-[16px] font-medium cursor-pointer transition-colors ${
      active
        ? "bg-[var(--fill-selected)] text-[var(--label-primary)]"
        : TONE_CLASS[tone]
    }`}
  >
    <span className="w-[16px] h-[16px] flex items-center justify-center shrink-0">{icon}</span>
    <span className="max-[940px]:hidden">{label}</span>
    {badge > 0 && (
      <span className="min-w-[17px] h-[17px] px-[4px] rounded-full bg-[var(--fill-selected)] text-[10.5px] leading-[17px] text-center font-semibold tabular-nums text-[var(--label-primary)]">
        {badge}
      </span>
    )}
  </button>
);
