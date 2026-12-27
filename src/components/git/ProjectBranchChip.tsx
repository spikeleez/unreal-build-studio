import React, { useRef, useState } from "react";
import { GitBranch, GitCommitHorizontal } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildProfile } from "../../types/models";
import { resolveGitTarget } from "../../utils/gitTarget";
import { ForgeChip } from "../ForgeChip";
import { ForgePopover } from "../ForgePopover";
import type { ProjectSlotProps } from "../hub/hubProject";
import { BranchPicker } from "./BranchPicker";

export const ProjectBranchChip: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  const { busyGitRoot, openBranch, openSurface, saveSpecificProfile, showToast } = useWorkspace();
  const [open, setOpen] = useState(false);
  const chipRef = useRef<HTMLButtonElement>(null);
  const { profile, gitRoot } = project;
  const target = resolveGitTarget(profile.gitConfig, {
    openBranch: project.checkedOutBranch,
    defaultBranch: project.defaultBranch,
  });

  const save = async (next: BuildProfile) => {
    try {
      await saveSpecificProfile(next);
    } catch (e) {
      showToast(String(e));
    }
  };

  const close = () => {
    setOpen(false);
    chipRef.current?.focus({ preventScroll: true });
  };

  const describe = () => {
    if (target.isCommit) return t(`Commit da build: ${target.name}`, `Build commit: ${target.name}`);
    return target.pullsFirst
      ? t(`Branch da build: ${target.name}, com pull antes`, `Build branch: ${target.name}, pulled first`)
      : t(`Branch da build: ${target.name}, sem pull`, `Build branch: ${target.name}, without a pull`);
  };

  const Icon = target.isCommit ? GitCommitHorizontal : GitBranch;

  return (
    <>
      <ForgeChip
        ref={chipRef}
        icon={<Icon className="w-[13px] h-[13px]" />}
        label={describe()}
        caret
        expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        {target.name}
      </ForgeChip>
      <ForgePopover
        open={open && gitRoot !== null}
        anchorRef={chipRef}
        width={380}
        onClose={() => setOpen(false)}
        className="p-[8px]"
      >
        {gitRoot && (
          <BranchPicker
            project={project}
            repoRoot={gitRoot}
            target={target}
            opening={busyGitRoot === gitRoot}
            onChange={save}
            onOpenBranch={(branch) => openBranch(project, branch)}
            onDone={close}
            onOpenRepository={() => {
              setOpen(false);
              openSurface("git", { profileId: profile.id });
            }}
          />
        )}
      </ForgePopover>
    </>
  );
};
