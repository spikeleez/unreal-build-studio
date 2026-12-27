import React, { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, Cpu, Gamepad2, History, Loader2, Plus, Radar, Settings, Upload } from "lucide-react";
import { useAppControllerContext, useWorkspace } from "../../app/AppControllerContext";
import { hasVisibleTitlebarUpdate } from "../../app/hooks/useAppUpdates";
import { useI18n } from "../../i18n";
import { ForgeMenu } from "../ForgeMenu";
import { useMotionTokens } from "../motion/MotionPreference";
import { ProgressRing } from "../ProgressRing";

const ACTION_CLASS =
  "h-[30px] rounded-[9px] px-[10px] flex items-center gap-[7px] text-[12.5px] leading-[16px] font-medium cursor-pointer transition-colors";

const TitleBarButton: React.FC<{
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  badge?: number;
  onClick: () => void;
  ref?: React.Ref<HTMLButtonElement>;
}> = ({ label, icon, active = false, badge = 0, onClick, ref }) => (
  <button
    ref={ref}
    type="button"
    title={label}
    aria-label={label}
    aria-pressed={active}
    onClick={onClick}
    className={`${ACTION_CLASS} ${
      active
        ? "bg-[var(--fill-hover)] text-[var(--label-primary)]"
        : "text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)]"
    }`}
  >
    <span className="w-[16px] h-[16px] flex items-center justify-center shrink-0">{icon}</span>
    <span className="max-[760px]:hidden">{label}</span>
    {badge > 0 && (
      <span className="min-w-[17px] h-[17px] px-[4px] rounded-full bg-[var(--fill-hover)] text-[10.5px] leading-[17px] text-center font-semibold tabular-nums text-[var(--label-primary)]">
        {badge}
      </span>
    )}
  </button>
);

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
}

export const TitleBarActions: React.FC<TitleBarActionsProps> = ({ onAddGame, onAddEngine }) => {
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
