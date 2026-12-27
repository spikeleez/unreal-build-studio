import React, { useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { useI18n } from "../../i18n";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeMenu, type ForgeMenuGroup } from "../ForgeMenu";

/** The `⋯` at the end of the header of a Hub group. */
export const GroupMenuButton: React.FC<{
  label: string;
  groups: readonly ForgeMenuGroup[];
}> = ({ label, groups }) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <ForgeIconButton
        ref={buttonRef}
        label={t(`Opções: ${label}`, `Options: ${label}`)}
        active={open}
        ariaHasPopup="menu"
        onClick={() => setOpen((prev) => !prev)}
      >
        <MoreHorizontal className="w-[16px] h-[16px]" />
      </ForgeIconButton>
      <ForgeMenu
        open={open}
        anchorRef={buttonRef}
        onClose={() => setOpen(false)}
        label={label}
        groups={groups}
      />
    </>
  );
};
