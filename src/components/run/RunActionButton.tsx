import React, { useState } from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildAction, BuildProfile } from "../../types/models";
import { createSequence, withSequence } from "../../utils/buildSteps";
import { BuildVerbOptions } from "./BuildVerbOptions";
import { RunActionMenu } from "./RunActionMenu";
import { FocusedView, SplitRunButton } from "./SplitRunButton";
import { SteamOnlyOptions } from "./SteamOnlyOptions";
import { useFeaturedAction } from "./useFeaturedAction";
import { useRunActions, type RunAction } from "./useRunActions";

type RunMenuView = "actions" | BuildAction;

const MENU_WIDTH = 340;
const OPTIONS_WIDTH = 392;

/** One click repeats the last action used. The arrow lists all of them. */
export const RunActionButton: React.FC<{ profile: BuildProfile }> = ({ profile }) => {
  const { t } = useI18n();
  const { history, changeProfile, openSurface } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<RunMenuView>("actions");
  const [featuredId, feature] = useFeaturedAction(profile.id);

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

  return (
    <SplitRunButton
      icon={current.icon}
      label={current.label}
      detail={current.detail}
      title={current.title}
      menuLabel={t("Outras ações", "Other actions")}
      open={open}
      popoverWidth={view === "actions" ? MENU_WIDTH : OPTIONS_WIDTH}
      onRun={() => run(current)}
      onOpenChange={(next) => (next ? show("actions") : close())}
    >
      <FocusedView key={view}>{renderView()}</FocusedView>
    </SplitRunButton>
  );
};
