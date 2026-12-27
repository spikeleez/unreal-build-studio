import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, RefreshCw, Search } from "lucide-react";
import { useRepoBranches } from "../../app/hooks/useRepoBranches";
import { useI18n } from "../../i18n";
import type { BuildProfile } from "../../types/models";
import { formatRelativePtBr } from "../../utils/format";
import {
  buildsInPlace,
  withPull,
  withTargetBranch,
  type GitTarget,
  type ProjectBranch,
} from "../../utils/gitTarget";
import type { HubProject } from "../hub/hubProject";
import { PullQuestion } from "./PullQuestion";

export interface BranchPickerProps {
  project: HubProject;
  repoRoot: string;
  target: GitTarget;
  /** The project folder is switching branches. */
  opening: boolean;
  onChange: (profile: BuildProfile) => Promise<void>;
  onOpenBranch: (branch: string) => Promise<void>;
  /** The branch and the pull are settled. */
  onDone: () => void;
  onOpenRepository: () => void;
}

const ROW_SELECTOR = "[data-branch-row]";

const BranchBadge: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="shrink-0 rounded-[5px] bg-[var(--fill-primary)] px-[5px] text-[10.5px] leading-[16px] text-[var(--label-secondary)]">
    {children}
  </span>
);

const BranchRow: React.FC<{
  branch: ProjectBranch;
  selected: boolean;
  onSelect: () => void;
}> = ({ branch, selected, onSelect }) => {
  const { t, lang } = useI18n();
  const details = [
    branch.lastCommitDate && formatRelativePtBr(branch.lastCommitDate, lang),
    branch.behind > 0 &&
      (branch.behind === 1
        ? t("1 commit novo no remoto", "1 new commit on the remote")
        : t(`${branch.behind} commits novos no remoto`, `${branch.behind} new commits on the remote`)),
    branch.ahead > 0 &&
      (branch.ahead === 1
        ? t("1 commit sem push", "1 unpushed commit")
        : t(`${branch.ahead} commits sem push`, `${branch.ahead} unpushed commits`)),
  ].filter(Boolean);

  return (
    <button
      type="button"
      data-branch-row
      aria-pressed={selected}
      onClick={onSelect}
      className={`w-full rounded-[9px] px-[10px] py-[7px] flex items-start gap-[10px] text-left cursor-pointer outline-none transition-colors focus-visible:bg-[var(--fill-hover)] ${
        selected ? "" : "hover:bg-[var(--fill-hover)]"
      }`}
    >
      <span className="min-w-0 flex-1 flex flex-col gap-[2px]">
        <span className="min-w-0 flex flex-wrap items-center gap-x-[6px] gap-y-[2px]">
          <span className="min-w-0 text-[12.5px] leading-[16px] font-medium text-[var(--label-primary)] [overflow-wrap:anywhere]">
            {branch.name}
          </span>
          {branch.isOpen && <BranchBadge>{t("aberta", "open")}</BranchBadge>}
          {branch.isRemoteOnly && <BranchBadge>{t("só no remoto", "remote only")}</BranchBadge>}
        </span>
        <span className="text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
          {details.join(" · ")}
        </span>
      </span>
      <Check
        className={`mt-[1px] w-[14px] h-[14px] shrink-0 text-[var(--profile-ink)] ${
          selected ? "opacity-100" : "opacity-0"
        }`}
      />
    </button>
  );
};

/** Branch of the next build. Choosing one never touches the project folder. */
export const BranchPicker: React.FC<BranchPickerProps> = ({
  project,
  repoRoot,
  target,
  opening,
  onChange,
  onOpenBranch,
  onDone,
  onOpenRepository,
}) => {
  const { t } = useI18n();
  const { profile, isRunning } = project;
  const { branches, fetching, error, fetchRemote, reload } = useRepoBranches(repoRoot, !isRunning);
  const [query, setQuery] = useState("");
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const questionRef = useRef<HTMLDivElement>(null);
  const awaitsAnswerRef = useRef(false);
  const selectedName = target.isCommit ? null : target.name;

  const matches = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    return (branches ?? []).filter((branch) => branch.name.toLowerCase().includes(wanted));
  }, [branches, query]);
  const isMissing =
    selectedName !== null &&
    Boolean(branches?.length) &&
    !fetching &&
    !branches?.some((branch) => branch.name === selectedName);

  const focusAnswer = () =>
    questionRef.current
      ?.querySelector<HTMLButtonElement>('[aria-checked="true"]')
      ?.focus({ preventScroll: true });

  useEffect(() => {
    searchRef.current?.focus({ preventScroll: true });
    listRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }, []);

  useEffect(() => {
    const question = questionRef.current;
    if (!question || !awaitsAnswerRef.current) return;
    awaitsAnswerRef.current = false;
    focusAnswer();
    // The question grows once the size of the copy is known.
    const observer = new ResizeObserver(() => question.scrollIntoView({ block: "nearest" }));
    observer.observe(question);
    return () => observer.disconnect();
  }, [selectedName]);

  const select = (branch: string) => {
    if (branch === selectedName) {
      focusAnswer();
      return;
    }
    awaitsAnswerRef.current = true;
    void onChange(withTargetBranch(profile, branch));
  };

  const answer = (pull: boolean) => {
    if (pull !== target.pullsFirst) void onChange(withPull(profile, pull));
    onDone();
  };

  const open = async (branch: string) => {
    await onOpenBranch(branch);
    await reload();
  };

  const moveFocus = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>(ROW_SELECTOR) ?? []);
    if (rows.length === 0) return;
    e.preventDefault();
    const current = rows.findIndex((row) => row === document.activeElement);
    const next = current + (e.key === "ArrowDown" ? 1 : -1);
    if (next < 0) searchRef.current?.focus();
    else rows[Math.min(next, rows.length - 1)].focus();
  };

  return (
    <div className="flex flex-col gap-[8px]" onKeyDown={moveFocus}>
      <form
        className="h-[34px] rounded-[9px] border border-[var(--border-control)] bg-[var(--surface-input)] pl-[10px] pr-[4px] flex items-center gap-[8px] transition-colors focus-within:border-[var(--profile-accent)]"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim() && matches.length > 0) select(matches[0].name);
          else focusAnswer();
        }}
      >
        <Search className="w-[13px] h-[13px] shrink-0 text-[var(--label-secondary)]" />
        <input
          ref={searchRef}
          type="text"
          value={query}
          spellCheck={false}
          aria-label={t("Buscar branch", "Search branch")}
          placeholder={t("Buscar branch", "Search branch")}
          onChange={(e) => setQuery(e.target.value)}
          className="flex-1 min-w-0 bg-transparent text-[12.5px] leading-[16px] text-[var(--label-primary)] placeholder:text-[var(--label-secondary)]/70 outline-none"
        />
        <button
          type="button"
          disabled={fetching}
          title={t("Buscar novidades no remoto", "Check the remote for changes")}
          aria-label={t("Buscar novidades no remoto", "Check the remote for changes")}
          onClick={() => void fetchRemote()}
          className="shrink-0 w-[26px] h-[26px] rounded-[7px] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)] cursor-pointer disabled:cursor-default"
        >
          <RefreshCw className={`w-[13px] h-[13px] ${fetching ? "animate-spin" : ""}`} />
        </button>
      </form>

      {target.isCommit && (
        <p className="m-0 px-[10px] text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
          {t(
            `Fixado no commit ${target.name}. Escolha uma branch para voltar ao mais recente.`,
            `Pinned to commit ${target.name}. Choose a branch to go back to the latest one.`
          )}
        </p>
      )}
      {isMissing && (
        <p className="m-0 px-[10px] text-[11.5px] leading-[15px] text-[var(--yellow)] [overflow-wrap:anywhere]">
          {t(
            `A branch ${selectedName} não existe mais. Escolha outra.`,
            `Branch ${selectedName} no longer exists. Choose another one.`
          )}
        </p>
      )}

      <ul
        ref={listRef}
        aria-label={t("Branches", "Branches")}
        className="m-0 p-0 list-none max-h-[308px] overflow-y-auto flex flex-col gap-[2px]"
      >
        {matches.map((branch) => {
          const isSelected = branch.name === selectedName;
          return (
            <li
              key={branch.name}
              className={`rounded-[10px] ${isSelected ? "bg-[var(--fill-primary)]" : ""}`}
            >
              <BranchRow
                branch={branch}
                selected={isSelected}
                onSelect={() => select(branch.name)}
              />
              {isSelected && (
                <PullQuestion
                  ref={questionRef}
                  profileId={profile.id}
                  pulls={target.pullsFirst}
                  inPlace={buildsInPlace(profile.gitConfig, branch.isOpen)}
                  hasPendingFiles={project.gitDirty}
                  openBranch={project.checkedOutBranch}
                  onOpenBranch={branch.isOpen || isRunning ? null : () => void open(branch.name)}
                  opening={opening}
                  onAnswer={answer}
                />
              )}
            </li>
          );
        })}
        {matches.length === 0 && (
          <li className="px-[10px] py-[12px] text-[12px] leading-[16px] text-[var(--label-secondary)]">
            {branches === null && !error
              ? t("Lendo as branches", "Reading branches")
              : t("Nenhuma branch encontrada.", "No branch found.")}
          </li>
        )}
      </ul>

      <div className="border-t border-[var(--divider)] pt-[8px] px-[4px] flex items-end justify-between gap-[12px]">
        <span className="min-w-0 text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
          {fetching ? (
            <span className="flex items-center gap-[5px]">
              <Loader2 className="w-[11px] h-[11px] shrink-0 animate-spin" />
              {t("Buscando novidades no remoto", "Checking the remote")}
            </span>
          ) : (
            error && (
              <span className="text-[var(--yellow)]" title={error}>
                {t(
                  "Sem resposta do remoto. A lista é a deste PC.",
                  "The remote did not answer. This is the list on this PC."
                )}
              </span>
            )
          )}
        </span>
        <button
          type="button"
          onClick={onOpenRepository}
          className="shrink-0 text-[11.5px] leading-[15px] font-medium text-[var(--profile-ink)] hover:underline cursor-pointer"
        >
          {t("Opções de Git", "Git options")}
        </button>
      </div>
    </div>
  );
};
