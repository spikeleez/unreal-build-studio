import React, { useRef, useState } from "react";
import { GitBranch } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { invalidateBranchesCache } from "../../app/services/fastCache";
import { useI18n } from "../../i18n";
import { formatCheckoutBranchMessage, formatPullBranchMessage } from "../../utils/format";
import { BranchSwitcherPopover } from "../BranchSwitcherPopover";
import { ForgeChip } from "../ForgeChip";
import type { ProjectSlotProps } from "../hub/hubProject";

export const ProjectBranchChip: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  const { openSurface, refreshHubProject, saveSpecificProfile, showToast } = useWorkspace();
  const [open, setOpen] = useState(false);
  const chipRef = useRef<HTMLButtonElement>(null);
  const { profile } = project;
  const repo = project.gitRoot ?? project.projectDir;
  const branch = project.checkedOutBranch || profile.gitConfig.targetBranch || "main";

  const selectBranch = async (name: string): Promise<boolean> => {
    try {
      const status = await api.gitCheckoutBranch(repo, name);
      const confirmed = status.currentBranch || name;
      invalidateBranchesCache(repo);
      await saveSpecificProfile({
        ...profile,
        gitConfig: { ...profile.gitConfig, targetMode: "branch", targetBranch: confirmed },
      });
      await refreshHubProject(profile.id);
      showToast(formatCheckoutBranchMessage(confirmed, status, t));
      return true;
    } catch (e) {
      showToast(String(e));
      return false;
    }
  };

  const pullBranch = async (name: string) => {
    const result = await api.gitPullBranch(repo, name, false);
    invalidateBranchesCache(repo);
    await refreshHubProject(profile.id);
    showToast(formatPullBranchMessage(result, t));
    return result;
  };

  return (
    <>
      <ForgeChip
        ref={chipRef}
        icon={<GitBranch className="w-[13px] h-[13px]" />}
        label={t(`Branch da build: ${branch}`, `Build branch: ${branch}`)}
        caret
        expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        {branch}
      </ForgeChip>
      <BranchSwitcherPopover
        open={open}
        anchorRef={chipRef}
        align="start"
        projectDir={repo}
        currentBranch={branch}
        onSelectBranch={selectBranch}
        onPullBranch={pullBranch}
        onOpenSourceSettings={() => openSurface("git", { profileId: profile.id })}
        onClose={() => setOpen(false)}
        onShowToast={showToast}
      />
    </>
  );
};
