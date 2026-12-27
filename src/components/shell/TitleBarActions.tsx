import React, { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, Cpu, Gamepad2, History, Loader2, Plus, Radar, Settings, Upload } from "lucide-react";
import { useAppControllerContext, useWorkspace } from "../../app/AppControllerContext";
import { hasVisibleTitlebarUpdate } from "../../app/hooks/useAppUpdates";
import { useI18n } from "../../i18n";
import { ForgeMenu } from "../ForgeMenu";
import { useMotionTokens } from "../motion/MotionPreference";
import { ProgressRing } from "../ProgressRing";
import { TitleBarButton } from "./TitleBarButton";

const UpdateButton: React.FC = () => {
  const { t } = useI18n();
  const { updates } = useAppControllerContext();
  const motionTokens = useMotionTokens();
  const snapshot = updates.updaterSnapshot;
  const visible = hasVisibleTitlebarUpdate(snapshot);
  const busy = snapshot?.phase === "downloading" || snapshot?.phase === "installing";
  const version = snapshot?.availableVersion ?? "";
  const label = t(`Atualizar para ${version}`, `Update to ${version}`);

  return (
    <AnimatePresence>
      {visible && (
        <motion.button
          key="titlebar-update"
          type="button"
          {...motionTokens.swap}
          onClick={updates.openUpdateModal}
          title={label}
          aria-label={label}
          className="h-[26px] px-[9px] rounded-full bg-[var(--tint-green)] border border-[var(--green)]/40 text-[var(--green)] flex items-center gap-[5px] text-[11.5px] font-semibold tabular-nums cursor-pointer hover:border-[var(--green)]/75 transition-colors"
        >
          {busy ? (
            <>
              <Loader2 className="w-[12px] h-[12px] animate-spin" />
              {snapshot.phase === "installing" ? 100 : snapshot.progressPercent}%
            </>
          ) : (
            <>
              <ArrowDown className="w-[13px] h-[13px] stroke-[2.4]" />
              {version}
            </>
          )}
        </motion.button>
      )}
    </AnimatePresence>
  );
};

export interface TitleBarActionsProps {
  onAddGame: () => void;
  onAddEngine: () => void;
  /** Menu of the actions over the whole Hub. */
  hubMenu: React.ReactNode;
}

export const TitleBarActions: React.FC<TitleBarActionsProps> = ({
  onAddGame,
  onAddEngine,
  hubMenu,
}) => {
  const { t } = useI18n();
  const { surfaces } = useAppControllerContext();
  const { isRunning, progress, buildQueue, openSurface, closeSurface, openAutoDetect, importProfile } =
    useWorkspace();
  const [addOpen, setAddOpen] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);

  const openId = surfaces.surface?.id ?? null;
  const pending = buildQueue.queue.items.filter((item) => item.status === "pending").length;

  const toggle = (id: "activity" | "settings") => {
    if (openId === id) closeSurface();
    else openSurface(id);
  };

  return (
    <div className="flex items-center gap-[2px]">
      <UpdateButton />
      <TitleBarButton
        ref={addRef}
        label={t("Adicionar", "Add")}
        icon={<Plus className="w-[15px] h-[15px]" />}
        active={addOpen}
        onClick={() => setAddOpen((prev) => !prev)}
      />
      {hubMenu}
      <TitleBarButton
        label={t("Atividade", "Activity")}
        icon={
          isRunning ? (
            <ProgressRing percent={progress?.percent ?? 0} size={16} />
          ) : (
            <History className="w-[15px] h-[15px]" />
          )
        }
        active={openId === "activity"}
        badge={pending}
        onClick={() => toggle("activity")}
      />
      <TitleBarButton
        label={t("Ajustes", "Settings")}
        icon={<Settings className="w-[15px] h-[15px]" />}
        active={openId === "settings"}
        onClick={() => toggle("settings")}
      />
      <ForgeMenu
        open={addOpen}
        anchorRef={addRef}
        onClose={() => setAddOpen(false)}
        label={t("Adicionar", "Add")}
        groups={[
          [
            {
              id: "game",
              label: t("Jogo", "Game"),
              icon: <Gamepad2 className="w-[15px] h-[15px]" />,
              onSelect: onAddGame,
            },
            {
              id: "engine",
              label: "Unreal Engine",
              icon: <Cpu className="w-[15px] h-[15px]" />,
              onSelect: onAddEngine,
            },
          ],
          [
            {
              id: "detect",
              label: t("Detectar no PC", "Detect on this PC"),
              icon: <Radar className="w-[15px] h-[15px]" />,
              onSelect: () => void openAutoDetect(),
            },
            {
              id: "import",
              label: t("Importar configuração", "Import configuration"),
              icon: <Upload className="w-[15px] h-[15px]" />,
              onSelect: () => void importProfile(),
            },
          ],
        ]}
      />
    </div>
  );
};
