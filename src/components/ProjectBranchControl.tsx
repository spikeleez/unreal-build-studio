import React, { useRef, useState } from "react";
import { ArrowDown, ChevronDown, GitBranch, Loader2 } from "lucide-react";
import { warmBranchesInBackground } from "../app/services/fastCache";
import { BranchSwitcherPopover } from "./BranchSwitcherPopover";
import { useI18n } from "../i18n";
import type { BuildProfile, GitBranchPullResult, GitRepoStatus } from "../types/models";
import { findLocalBranchInfo, resolveTargetBranchDisplay } from "../utils/format";

export interface ProjectBranchControlProps {
  profile: BuildProfile;
  gitStatus: GitRepoStatus | null;
  projectDir: string;
  isRunning: boolean;
  pullingBranch: string | null;
  onSelectBranch: (branchName: string) => Promise<boolean>;
  onPullBranch: (branchName: string) => Promise<GitBranchPullResult | null>;
  onOpenSourceSettings: () => void;
  onShowToast: (msg: string) => void;
}

/** Build branch chip with switch/pull popover and a quick pull action for the active branch. */
export const ProjectBranchControl: React.FC<ProjectBranchControlProps> = ({
  profile,
  gitStatus,
  projectDir,
  isRunning,
  pullingBranch,
  onSelectBranch,
  onPullBranch,
  onOpenSourceSettings,
  onShowToast,
}) => {
  const { t } = useI18n();
  const [branchPopoverOpen, setBranchPopoverOpen] = useState(false);
  const branchAnchorRef = useRef<HTMLButtonElement>(null);

  const branchDisplay = resolveTargetBranchDisplay(profile, gitStatus);
  const branchBehind = findLocalBranchInfo(gitStatus, branchDisplay)?.behind ?? 0;
  const gitRootDir = gitStatus?.repoRoot || projectDir;
  const canPullActiveBranch =
    Boolean(gitStatus?.isGitRepo) &&
    profile.gitConfig.targetMode !== "commit" &&
    Boolean(branchDisplay) &&
    branchDisplay !== "HEAD" &&
    branchDisplay !== "default";
  const isPullingActiveBranch = Boolean(pullingBranch);

  return (
    <div className="relative flex items-center gap-[4px]">
      <button
        ref={branchAnchorRef}
        type="button"
        onMouseEnter={() => {
          if (gitRootDir) warmBranchesInBackground(gitRootDir);
        }}
        onClick={() => {
          if (gitStatus?.isGitRepo && gitRootDir) {
            setBranchPopoverOpen((prev) => !prev);
          } else {
            onOpenSourceSettings();
          }
        }}
        title={
          gitStatus?.isGitRepo
            ? t(
                `${branchDisplay} — Trocar ou atualizar (pull) uma branch específica`,
                `${branchDisplay} — Switch or pull a specific branch`
              )
            : projectDir
        }
        className="h-[26px] px-[9px] rounded-[7px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] flex items-center gap-[5px] text-[11.5px] font-mono text-[var(--label-primary)] cursor-pointer transition-colors"
      >
        <GitBranch className="w-[12px] h-[12px] text-[var(--cyan)] shrink-0" />
        <span className="max-w-[320px] truncate">{branchDisplay}</span>
        {branchBehind > 0 && (
          <span
            className="inline-flex items-center gap-[1px] px-[4px] py-[0.5px] rounded bg-[rgba(255,214,10,0.16)] text-[10px] font-mono text-[var(--yellow)] shrink-0"
            title={t(
              `${branchBehind} commit(s) atrás do remoto`,
              `${branchBehind} commit(s) behind remote`
            )}
          >
            <ArrowDown className="w-[9px] h-[9px]" />
            {branchBehind}
          </span>
        )}
        {gitStatus?.isGitRepo && (
          <ChevronDown className="w-[11px] h-[11px] text-[var(--label-secondary)] shrink-0" />
        )}
      </button>

      {canPullActiveBranch && (
        <button
          type="button"
          disabled={isRunning || isPullingActiveBranch}
          onClick={() => void onPullBranch(branchDisplay)}
          title={t(
            `Fazer pull somente da branch "${branchDisplay}" (sem alterar outras branches)`,
            `Pull only branch "${branchDisplay}" (without affecting other branches)`
          )}
          className={`h-[26px] px-[8px] rounded-[7px] border flex items-center gap-[4px] text-[11px] font-medium cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-default ${
            branchBehind > 0
              ? "border-[rgba(255,214,10,0.45)] bg-[rgba(255,214,10,0.14)] text-[var(--yellow)] hover:bg-[rgba(255,214,10,0.22)]"
              : "border-[var(--divider)] bg-[var(--fill-primary)] text-[var(--label-secondary)] hover:bg-[var(--fill-hover)] hover:text-[var(--label-primary)]"
          }`}
        >
          {isPullingActiveBranch ? (
            <Loader2 className="w-[11px] h-[11px] animate-spin" />
          ) : (
            <ArrowDown className="w-[11px] h-[11px]" />
          )}
          <span>
            {isPullingActiveBranch
              ? t("Atualizando…", "Pulling…")
              : branchBehind > 0
              ? t(`Pull (${branchBehind})`, `Pull (${branchBehind})`)
              : "Pull"}
          </span>
        </button>
      )}

      {gitRootDir && (
          <BranchSwitcherPopover
            open={branchPopoverOpen}
            anchorRef={branchAnchorRef}
            projectDir={gitRootDir}
            currentBranch={branchDisplay}
            align="start"
            onSelectBranch={onSelectBranch}
            onPullBranch={onPullBranch}
            onOpenSourceSettings={onOpenSourceSettings}
            onClose={() => setBranchPopoverOpen(false)}
            onShowToast={onShowToast}
          />
      )}
    </div>
  );
};
