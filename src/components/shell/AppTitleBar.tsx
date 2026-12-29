import React from "react";
import windowIconUrl from "../../assets/window-icon.png";
import { WindowControls } from "./WindowControls";

export const TITLE_BAR_HEIGHT_CLASS = "h-[44px]";

/** Window chrome. `children` holds the global actions, absent while the app starts. */
export const AppTitleBar: React.FC<{
  onRequestClose: () => void;
  children?: React.ReactNode;
}> = ({ onRequestClose, children }) => (
  <header
    data-tauri-drag-region
    className={`no-select fixed inset-x-0 top-0 z-[45] ${TITLE_BAR_HEIGHT_CLASS} flex items-center justify-between gap-[12px] pl-[16px]`}
  >
    <div data-tauri-drag-region className="flex items-center gap-[9px] min-w-0 h-full flex-1">
      <img
        src={windowIconUrl}
        alt=""
        className="w-[18px] h-[18px] object-contain shrink-0 pointer-events-none"
        draggable={false}
      />
      <span
        data-tauri-drag-region
        data-particle-shield
        className="min-w-0 truncate text-[12.5px] leading-[16px] font-medium text-[var(--label-secondary)]"
      >
        Unreal Build Studio
      </span>
    </div>
    <div data-particle-shield className="h-full flex items-center gap-[10px] shrink-0">
      {children}
      <WindowControls onRequestClose={onRequestClose} />
    </div>
  </header>
);
