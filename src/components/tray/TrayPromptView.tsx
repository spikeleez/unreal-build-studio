import React, { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { motion, MotionConfig } from "motion/react";
import { api } from "../../api/tauri";
import { I18nProvider } from "../../i18n";
import type { TraySnapshot } from "../../types/models";
import { MODAL_SPRING } from "../MotionPrimitives";
import { RunningTaskPrompt } from "./RunningTaskPrompt";
import { applyRootAppearance } from "./trayFormatting";
import { useWindowHeightReporter } from "./useWindowHeightReporter";

export const TrayPromptView: React.FC = () => {
  const [prompt, setPrompt] = useState<{
    kind: string;
    profileId?: string | null;
  } | null>(null);
  const [snapshot, setSnapshot] = useState<TraySnapshot | null>(null);
  const [liveElapsed, setLiveElapsed] = useState(0);
  const reportHeightRef = useWindowHeightReporter(
    (height) => void api.resizePromptWindow(height),
    { padding: 28, minHeight: 200 }
  );

  useEffect(() => {
    api.getTraySnapshot().then((s) => {
      if (s) {
        setSnapshot(s);
        setLiveElapsed(s.elapsedSecs || 0);
        applyRootAppearance(s.theme, s.accentColor);
      }
    });
    api.getActivePrompt().then((p) => {
      if (p) setPrompt(p);
    });

    const unsubs: Array<() => void> = [];
    listen<TraySnapshot>("tray-snapshot-updated", (ev) => {
      setSnapshot(ev.payload);
      setLiveElapsed(ev.payload.elapsedSecs || 0);
      applyRootAppearance(ev.payload.theme, ev.payload.accentColor);
    }).then((u) => unsubs.push(u));

    listen<{ kind: string; profileId?: string | null }>(
      "tray-prompt-open",
      (ev) => {
        setPrompt(ev.payload);
      }
    ).then((u) => unsubs.push(u));

    return () => unsubs.forEach((u) => u());
  }, []);

  useEffect(() => {
    if (!snapshot?.isRunning) return;
    const timer = window.setInterval(() => setLiveElapsed((v) => v + 1), 1000);
    return () => window.clearInterval(timer);
  }, [snapshot?.isRunning]);

  if (!prompt) {
    return <div className="w-[604px] h-[360px] bg-transparent" />;
  }

  return (
    <I18nProvider language={snapshot?.language || "pt-BR"}>
      <MotionConfig reducedMotion="user">
        <div className="p-[14px] w-[604px] select-none bg-transparent">
          <motion.div
            ref={reportHeightRef}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={MODAL_SPRING}
          >
            {(prompt.kind === "confirm-exit-active" ||
              prompt.kind === "confirm-cancel") && (
              <RunningTaskPrompt
                mode={prompt.kind === "confirm-cancel" ? "cancel" : "exit"}
                snapshot={snapshot}
                elapsedSecs={liveElapsed}
                onKeepRunning={() => void api.hidePromptWindow()}
                onInterrupt={() => {
                  void api.hidePromptWindow();
                  if (prompt.kind === "confirm-cancel") {
                    void api.triggerTrayCommand("cancel", null);
                  } else {
                    void api.exitApplication(true);
                  }
                }}
              />
            )}
          </motion.div>
        </div>
      </MotionConfig>
    </I18nProvider>
  );
};
