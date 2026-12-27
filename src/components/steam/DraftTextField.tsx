import React, { useEffect, useState } from "react";
import { useLatestRef } from "../../hooks/useLatestRef";
import { ForgeTextField } from "../ForgeUI";

export type DraftTextFieldProps = Omit<
  React.ComponentProps<typeof ForgeTextField>,
  "value" | "onChange" | "onBlur" | "onKeyDown"
> & {
  value: string;
  onCommit: (value: string) => void;
};

/** Text field whose value only counts when the person leaves it, for values that are parsed or checked. */
export const DraftTextField: React.FC<DraftTextFieldProps> = ({ value, onCommit, ...rest }) => {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  const pendingRef = useLatestRef({ draft, value, onCommit });
  const commit = () => {
    const pending = pendingRef.current;
    if (pending.draft !== pending.value) pending.onCommit(pending.draft);
  };
  const commitRef = useLatestRef(commit);

  // Closing the surface removes the field without a blur event.
  useEffect(() => () => commitRef.current(), [commitRef]);

  return (
    <ForgeTextField
      {...rest}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
    />
  );
};
