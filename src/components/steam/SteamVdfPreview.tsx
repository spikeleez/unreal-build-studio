import React, { useState } from "react";
import { useI18n } from "../../i18n";
import type { VdfPreview } from "../../types/models";
import { ForgeButton } from "../ForgeUI";

/** Scripts handed to SteamPipe, for checking what an upload will do. */
export const SteamVdfPreview: React.FC<{ preview: VdfPreview | null }> = ({ preview }) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const scripts: [string, string][] = preview
    ? [[preview.appVdfName, preview.appVdfContent], ...preview.depotVdfs]
    : [];

  return (
    <div className="flex flex-col gap-[10px]">
      <div>
        <ForgeButton size="sm" aria-expanded={open} disabled={!preview} onClick={() => setOpen((prev) => !prev)}>
          {open
            ? t("Ocultar scripts do envio", "Hide upload scripts")
            : t("Ver scripts do envio", "View upload scripts")}
        </ForgeButton>
      </div>
      {open &&
        scripts.map(([name, content]) => (
          <figure key={name} className="m-0 flex flex-col gap-[6px] min-w-0">
            <figcaption className="text-[11px] leading-[14px] font-mono-code text-[var(--label-secondary)]">
              {name}
            </figcaption>
            <pre className="m-0 rounded-[10px] border border-[var(--divider)] bg-[var(--surface-code)] p-[12px] text-[11px] leading-[16px] font-mono-code text-[var(--label-secondary)] overflow-x-auto">
              {content}
            </pre>
          </figure>
        ))}
    </div>
  );
};
