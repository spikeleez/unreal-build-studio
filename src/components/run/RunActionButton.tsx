import React, { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildAction, BuildProfile } from "../../types/models";
import { createSequence, withSequence } from "../../utils/buildSteps";
import { ForgePopover } from "../ForgePopover";
import { BuildVerbOptions } from "./BuildVerbOptions";
import { RunActionMenu } from "./RunActionMenu";
import { SteamOnlyOptions } from "./SteamOnlyOptions";
import { useFeaturedAction } from "./useFeaturedAction";
import { useRunActions, type RunAction } from "./useRunActions";

type RunMenuView = "actions" | BuildAction;

const MENU_WIDTH = 340;
const OPTIONS_WIDTH = 392;

const HALF_CLASS =
  "cursor-pointer transition-colors duration-150 hover:bg-[var(--fill-hover)] active:bg-[var(--fill-selected)]";

/** Takes the focus when the menu opens or changes, so the keyboard continues inside it. */
const FocusedView: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const viewRef = useRef<HTMLDivElement>(null);
  useEffect(() => viewRef.current?.focus({ preventScroll: true }), []);
  return (
    <div ref={viewRef} tabIndex={-1} className="outline-none">
      {children}
    </div>
  );
};

/** One click repeats the last action used. The arrow lists all of them. */
export const RunActionButton: React.FC<{ profile: BuildProfile }> = ({ profile }) => {
  const { t } = useI18n();
  const { history, changeProfile, openSurface } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<RunMenuView>("actions");
  const [featuredId, feature] = useFeaturedAction(profile.id);
  const groupRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLButtonElement>(null);

  const show = (next: RunMenuView) => {
    setView(next);
    setOpen(true);
  };
  const close = () => setOpen(false);

  const actions = useRunActions(profile, { onOpenOptions: show });
  const current = actions.find((action) => action.id === featuredId) ?? actions[0];

  const run = (action: RunAction) => {
    close();
    feature(action.id);
    action.run();
  };

  const configure = (action: RunAction) => {
    close();
    action.configure();
  };

  const createList = () => {
    const sequence = createSequence(profile, history);
    close();
    changeProfile(withSequence(profile, sequence));
    feature(sequence.id);
    openSurface("sequence", { profileId: profile.id, params: { sequenceId: sequence.id } });
  };

  const renderView = () => {
    if (view === "actions") {
      return (
        <RunActionMenu
          actions={actions}
          currentId={current.id}
          onRun={run}
          onConfigure={configure}
          onCreateSequence={createList}
        />
      );
    }
    const options = {
      profile,
      onBack: () => setView("actions"),
      onClose: close,
      onUsed: () => feature(view),
    };
    if (view === "steam_only") return <SteamOnlyOptions {...options} />;
    const action = actions.find(({ id }) => id === view);
    return <BuildVerbOptions {...options} action={view} onRun={() => action?.run()} />;
  };

  const menuLabel = t("Outras ações", "Other actions");

  return (
    <>
      <div
        ref={groupRef}
        role="group"
        aria-label={current.label}
        className="self-start h-[32px] max-w-full min-w-0 inline-flex items-stretch rounded-[9px] bg-[var(--fill-primary)] text-[var(--label-primary)]"
      >
        <button
          type="button"
          title={current.title}
          onClick={() => run(current)}
          className={`min-w-0 rounded-l-[9px] pl-[10px] pr-[9px] inline-flex items-center gap-[7px] text-[12.5px] leading-[16px] ${HALF_CLASS}`}
        >
          <span className="shrink-0 flex items-center">{current.icon}</span>
          <span className="shrink-0 max-w-[190px] truncate font-semibold">{current.label}</span>
          {current.detail && (
            <span className="min-w-0 truncate text-[12px] text-[var(--label-secondary)]">
              {current.detail}
            </span>
          )}
        </button>
        <span aria-hidden="true" className="my-[8px] w-px shrink-0 bg-current opacity-20" />
        <button
          ref={arrowRef}
          type="button"
          title={menuLabel}
          aria-label={menuLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => (open ? close() : show("actions"))}
          className={`w-[26px] shrink-0 rounded-r-[9px] flex items-center justify-center ${HALF_CLASS}`}
        >
          <ChevronDown
            className={`w-[13px] h-[13px] transition-transform duration-150 ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>
      <ForgePopover
        open={open}
        anchorRef={arrowRef}
        alignRef={groupRef}
        onClose={close}
        width={view === "actions" ? MENU_WIDTH : OPTIONS_WIDTH}
        role="dialog"
      >
        <FocusedView key={view}>{renderView()}</FocusedView>
      </ForgePopover>
    </>
  );
};
