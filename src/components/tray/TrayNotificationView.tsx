import React, { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { motion, MotionConfig } from "motion/react";
import { X } from "lucide-react";
import { api } from "../../api/tauri";
import windowIconUrl from "../../assets/window-icon.png";
import { I18nProvider, tx } from "../../i18n";
import type { AppLanguage, TrayNotificationPayload } from "../../types/models";
import { MODAL_SPRING } from "../MotionPrimitives";
import { applyRootAppearance } from "./trayFormatting";
import { useWindowHeightReporter } from "./useWindowHeightReporter";

export const TrayNotificationView: React.FC = () => {
  const [payload, setPayload] = useState<TrayNotificationPayload | null>(null);
  const [hovered, setHovered] = useState(false);
  const reportHeightRef = useWindowHeightReporter(
    (height) => void api.resizeNotifyWindow(height),
    { padding: 24, minHeight: 140 }
  );

  useEffect(() => {
    api.getTrayNotification().then((p) => {
      if (p) {
        setPayload(p);
        applyRootAppearance(p.theme, p.accentColor);
      }
    });
    const unsubPromise = listen<TrayNotificationPayload>(
      "tray-notification-updated",
      (ev) => {
        setPayload(ev.payload);
        applyRootAppearance(ev.payload.theme, ev.payload.accentColor);
      }
    );
    return () => {
      void unsubPromise.then((u) => u());
    };
  }, []);

  useEffect(() => {
    if (!payload || hovered) return;
    const timer = window.setTimeout(() => {
      void api.hideTrayNotification();
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [payload, hovered]);

  const lang: AppLanguage = payload?.language || "pt-BR";
  const t = (pt: string, en: string) => tx(lang, pt, en);

  if (!payload) {
    return <div className="w-[380px] h-[200px] bg-transparent" />;
  }

  const titleColor =
    payload.kind === "success"
      ? "text-[var(--green)]"
      : payload.kind === "failed"
      ? "text-[var(--red)]"
      : "text-[var(--yellow)]";

  return (
    <I18nProvider language={lang}>
      <MotionConfig reducedMotion="user">
        <div
          className="p-[12px] w-[380px] select-none bg-transparent"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
        >
          <motion.div
            ref={reportHeightRef}
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={MODAL_SPRING}
            className="w-[356px] forge-ambient-tray border border-[var(--divider)] rounded-[16px] shadow-[0_14px_34px_rgba(0,0,0,0.36)] overflow-hidden flex flex-col"
          >
            <div className="flex items-center justify-between px-[22px] pt-[18px] pb-[10px]">
              <div className="flex items-center gap-[8px]">
                <img
                  src={windowIconUrl}
                  alt=""
                  className="w-[16px] h-[16px] object-contain"
                  draggable={false}
                />
                <span className="text-[11px] leading-[14px] font-medium text-[var(--label-secondary)]">
                  Unreal Build Studio
                </span>
              </div>
              <button
                type="button"
                onClick={() => void api.hideTrayNotification()}
                aria-label={t("Fechar notificação", "Close notification")}
                className="w-[26px] h-[26px] -mr-[4px] rounded-[8px] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors"
              >
                <X className="w-[14px] h-[14px]" />
              </button>
            </div>

            <div className="px-[22px] pb-[16px] flex flex-col gap-[6px]">
              <p
                className={`text-[16px] leading-[20px] font-bold m-0 ${titleColor}`}
              >
                {payload.title}
              </p>
              <p className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] m-0">
                {payload.subtitle}
              </p>
              <p className="text-[12px] leading-[17px] text-[var(--label-secondary)] m-0">
                {payload.body}
              </p>
            </div>

            <div className="px-[22px] pb-[20px]">
              <button
                type="button"
                onClick={() => {
                  void api.hideTrayNotification();
                  void api.showMainWindow(payload.screenTarget || "history");
                }}
                className="w-full h-[40px] rounded-[12px] bg-[var(--surface-control)] hover:bg-[var(--surface-control-hover)] border border-[var(--border-control)] text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] cursor-pointer transition-colors"
              >
                {t("Ver resultado", "View result")}
              </button>
            </div>
          </motion.div>
        </div>
      </MotionConfig>
    </I18nProvider>
  );
};
