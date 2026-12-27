import React from "react";

/** Key that a click inserts in the field being edited. */
export const ForgeTokenButton: React.FC<{
  token: string;
  title: string;
  onInsert: (token: string) => void;
}> = ({ token, title, onInsert }) => (
  <button
    type="button"
    title={title}
    onClick={() => onInsert(token)}
    className="max-w-full truncate px-[8px] py-[4px] rounded-[8px] border border-[var(--divider)] bg-[var(--surface-control)] font-mono-code text-[11px] leading-[15px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:border-[var(--border-control)] cursor-pointer transition-colors"
  >
    {token}
  </button>
);
