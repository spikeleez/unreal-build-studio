import React from "react";
import { AutomationView } from "../../views/AutomationView";
import { useWorkspace } from "../AppControllerContext";

export const AutomationScreen: React.FC = () => {
  const { profile, profiles, showToast } = useWorkspace();

  return <AutomationView profiles={profiles} activeProfile={profile} onNotify={showToast} />;
};
