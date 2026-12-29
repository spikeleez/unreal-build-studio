import React from "react";

/** Next step beside the result of the last run on a card. */
export const StatusLinkButton: React.FC<{ onClick: () => void; children: React.ReactNode }> = ({
  onClick,
  children,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="shrink-0 rounded-[5px] text-[12px] leading-[16px] font-medium text-[var(--profile-ink)] hover:underline underline-offset-[3px] cursor-pointer"
  >
    {children}
  </button>
);
