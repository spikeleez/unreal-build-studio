import React from "react";
import type { ProjectSlotProps } from "../hub/hubProject";
import { SteamGuardPrompt } from "./SteamGuardPrompt";
import { useSteamGuard } from "./useSteamGuard";

export const SteamGuardInline: React.FC<ProjectSlotProps> = ({ project }) => {
  const request = useSteamGuard(project.isRunning);
  return request && <SteamGuardPrompt prompt={request.prompt} onSubmitCode={request.submitCode} />;
};
