import React, { useRef, useState } from "react";
import { Cpu, Gamepad2, History, Plus, Puzzle, Radar, Settings, Upload } from "lucide-react";
import { useAppControllerContext, useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { ForgeMenu } from "../ForgeMenu";
import { ProgressRing } from "../ProgressRing";
import { TitleBarButton } from "./TitleBarButton";
import { UpdateButton } from "./UpdateButton";

export interface TitleBarActionsProps {
  onAddGame: () => void;
  onAddEngine: () => void;
  onAddPlugin: () => void;
  /** Menu of the actions over the whole Hub. */
  hubMenu: React.ReactNode;
}

export const TitleBarActions: React.FC<TitleBarActionsProps> = ({
  onAddGame,
  onAddEngine,
  onAddPlugin,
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
            {
              id: "plugin",
              label: "Plugin",
              icon: <Puzzle className="w-[15px] h-[15px]" />,
              onSelect: onAddPlugin,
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
