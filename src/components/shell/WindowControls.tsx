import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { useI18n } from "../../i18n";

const CONTROL_CLASS =
  "h-full w-[44px] flex items-center justify-center text-[var(--label-secondary)] transition-colors cursor-default";
const NEUTRAL_HOVER = "hover:bg-[var(--fill-hover)] hover:text-[var(--label-primary)]";

export const WindowControls: React.FC<{ onRequestClose: () => void }> = ({ onRequestClose }) => {
  const { t } = useI18n();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let alive = true;
    let stop: (() => void) | null = null;
    const appWindow = getCurrentWindow();
    const refresh = () =>
      appWindow
        .isMaximized()
        .then((value) => alive && setMaximized(value))
        .catch(() => {});
    void refresh();
    appWindow
      .onResized(() => void refresh())
      .then((unlisten) => {
        if (alive) stop = unlisten;
        else unlisten();
      })
      .catch(() => {});
    return () => {
      alive = false;
      stop?.();
    };
  }, []);

  const maximizeLabel = maximized ? t("Restaurar", "Restore") : t("Maximizar", "Maximize");

  return (
    <div className="flex items-stretch h-full shrink-0">
      <button
        type="button"
        onClick={() => void getCurrentWindow().minimize().catch(() => {})}
        title={t("Minimizar", "Minimize")}
        aria-label={t("Minimizar", "Minimize")}
        className={`${CONTROL_CLASS} ${NEUTRAL_HOVER}`}
      >
        <Minus className="w-[14px] h-[14px]" strokeWidth={1.6} />
      </button>
      <button
        type="button"
        onClick={() => void getCurrentWindow().toggleMaximize().catch(() => {})}
        title={maximizeLabel}
        aria-label={maximizeLabel}
        className={`${CONTROL_CLASS} ${NEUTRAL_HOVER}`}
      >
        {maximized ? (
          <Copy className="w-[12px] h-[12px] -scale-x-100" strokeWidth={1.6} />
        ) : (
          <Square className="w-[11px] h-[11px]" strokeWidth={1.6} />
        )}
      </button>
      <button
        type="button"
        onClick={onRequestClose}
        title={t("Fechar", "Close")}
        aria-label={t("Fechar", "Close")}
        className={`${CONTROL_CLASS} hover:bg-[#e5383b] hover:text-white`}
      >
        <X className="w-[15px] h-[15px]" strokeWidth={1.6} />
      </button>
    </div>
  );
};
