import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, Check, Loader2, RefreshCw, Search } from "lucide-react";
import { useRepoBranches } from "../../app/hooks/useRepoBranches";
import { useI18n } from "../../i18n";
import type { BuildProfile } from "../../types/models";
import { formatRelativePtBr } from "../../utils/format";
import {
  withPull,
  withTargetBranch,
  type GitTarget,
  type ProjectBranch,
} from "../../utils/gitTarget";
import type { HubProject } from "../hub/hubProject";

export interface BranchPickerProps {
  project: HubProject;
  repoRoot: string;
  target: GitTarget;
  onChange: (profile: BuildProfile) => Promise<void>;
  /** The branch is chosen. */
  onDone: () => void;
  onOpenRepository: () => void;
}

const ROW_SELECTOR = "[data-branch-row]";

const BranchBadge: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="shrink-0 rounded-[5px] bg-[var(--fill-primary)] px-[5px] text-[10.5px] leading-[16px] text-[var(--label-secondary)]">
    {children}
  </span>
);

/** Kept for the project, so it is the same for whatever branch is chosen next. */
const PullToggle: React.FC<{ pulls: boolean; onToggle: () => void }> = ({ pulls, onToggle }) => {
  const { t } = useI18n();
  const state = pulls
    ? t("Com pull antes da build", "Pulls before the build")
    : t("Sem pull antes da build", "Does not pull before the build");

  return (
    <button
      type="button"
      title={state}
      aria-label={t("Fazer pull antes da build", "Pull before the build")}
      aria-pressed={pulls}
      onClick={onToggle}
      className={`shrink-0 w-[26px] h-[26px] rounded-[7px] flex items-center justify-center cursor-pointer outline-none transition-colors hover:bg-[var(--fill-hover)] focus-visible:bg-[var(--fill-hover)] ${
        pulls
          ? "bg-[var(--fill-selected)] text-[var(--profile-ink)]"
          : "text-[var(--label-secondary)]/60 hover:text-[var(--label-primary)]"
      }`}
    >
      <ArrowDownToLine className="w-[14px] h-[14px]" />
    </button>
  );
};

const BranchRow: React.FC<{
  branch: ProjectBranch;
  selected: boolean;
  /** Only told by the chosen branch. */
  pulls: boolean;
  onSelect: () => void;
  onTogglePull: () => void;
}> = ({ branch, selected, pulls, onSelect, onTogglePull }) => {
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
    <li
      className={`rounded-[10px] flex items-center ${
        selected ? "bg-[var(--fill-primary)] pr-[10px] gap-[6px]" : ""
      }`}
    >
      <button
        type="button"
        data-branch-row
        aria-pressed={selected}
        onClick={onSelect}
        className={`min-w-0 flex-1 rounded-[9px] px-[10px] py-[7px] flex flex-col gap-[2px] text-left cursor-pointer outline-none transition-colors focus-visible:bg-[var(--fill-hover)] ${
          selected ? "" : "hover:bg-[var(--fill-hover)]"
        }`}
      >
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
      </button>
      {selected && (
        <>
          <PullToggle pulls={pulls} onToggle={onTogglePull} />
          <Check className="w-[14px] h-[14px] shrink-0 text-[var(--profile-ink)]" />
        </>
      )}
    </li>
  );
};

/** Branch of the next build. Choosing one never touches the project folder. */
export const BranchPicker: React.FC<BranchPickerProps> = ({
  project,
  repoRoot,
  target,
  onChange,
  onDone,
  onOpenRepository,
}) => {
  const { t } = useI18n();
  const { profile, isRunning } = project;
  const { branches, fetching, error, fetchRemote } = useRepoBranches(repoRoot, !isRunning);
  const [query, setQuery] = useState("");
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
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

  useEffect(() => {
    searchRef.current?.focus({ preventScroll: true });
    listRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }, []);

  const select = (branch: string) => {
    if (branch !== selectedName) void onChange(withTargetBranch(profile, branch));
    onDone();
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
        className="h-[34px] rounded-[9px] border border-transparent bg-[var(--surface-input)] pl-[10px] pr-[4px] flex items-center gap-[8px] transition-colors focus-within:border-[var(--profile-accent)]"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim() && matches.length > 0) select(matches[0].name);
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
        {matches.map((branch) => (
          <BranchRow
            key={branch.name}
            branch={branch}
            selected={branch.name === selectedName}
            pulls={target.pullsFirst}
            onSelect={() => select(branch.name)}
            onTogglePull={() => void onChange(withPull(profile, !target.pullsFirst))}
          />
        ))}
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
