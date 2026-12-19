import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  GitBranch,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import { api } from "../api/tauri";
import {
  getCachedBranches,
  invalidateBranchesCache,
  setCachedBranches,
} from "../app/services/fastCache";
import { BrandIconGitBash } from "./BrandIcons";
import { useI18n } from "../i18n";
import type { GitBranchPullResult, GitBranchesSnapshot } from "../types/models";
import { formatRelativePtBr } from "../utils/format";

export interface BranchSwitcherPopoverProps {
  projectDir: string;
  currentBranch: string;
  align?: "left" | "right";
  onSelectBranch: (branchName: string) => Promise<boolean>;
  onPullBranch: (branchName: string) => Promise<GitBranchPullResult | null>;
  onOpenGitBash?: () => void;
  onOpenSourceSettings?: () => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}

export const BranchSwitcherPopover: React.FC<BranchSwitcherPopoverProps> = ({
  projectDir,
  currentBranch,
  align = "right",
  onSelectBranch,
  onPullBranch,
  onOpenGitBash,
  onOpenSourceSettings,
  onClose,
  onShowToast,
}) => {
  const { t, lang } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [snapshot, setSnapshot] = useState<GitBranchesSnapshot | null>(() =>
    getCachedBranches(projectDir)
  );
  const [loading, setLoading] = useState<boolean>(() => !getCachedBranches(projectDir));
  const [fetching, setFetching] = useState(false);
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const [switchedOk, setSwitchedOk] = useState<string | null>(null);
  const [pullingName, setPullingName] = useState<string | null>(null);
  const [pulledOk, setPulledOk] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const busy = Boolean(switchingTo || pullingName);

  const loadRepo = async (showSpinnerIfEmpty = true) => {
    if (showSpinnerIfEmpty && !getCachedBranches(projectDir)) {
      setLoading(true);
    }
    try {
      const res = await api.gitListBranchesFast(projectDir);
      setCachedBranches(projectDir, res);
      setSnapshot(res);
    } catch {
      if (!snapshot) setSnapshot(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const cached = getCachedBranches(projectDir);
    if (cached) {
      setSnapshot(cached);
      setLoading(false);
    }
    void loadRepo(!cached);
  }, [projectDir]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (busy) return;
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onClose, busy]);

  const handleFetch = async () => {
    setFetching(true);
    setActionError(null);
    try {
      await api.gitFetch(projectDir);
      invalidateBranchesCache(projectDir);
      await loadRepo(false);
      onShowToast(t("Branches atualizadas com git fetch.", "Branches synced via git fetch."));
    } catch (e) {
      onShowToast(String(e));
    } finally {
      setFetching(false);
    }
  };

  const handlePickBranch = async (branchName: string, isCurrent: boolean) => {
    if (busy || switchedOk) return;
    if (isCurrent) {
      onClose();
      return;
    }
    setActionError(null);
    setSwitchingTo(branchName);
    try {
      const ok = await onSelectBranch(branchName);
      if (ok) {
        setSwitchingTo(null);
        setSwitchedOk(branchName);
        window.setTimeout(() => {
          onClose();
        }, 420);
      } else {
        setSwitchingTo(null);
        setActionError(
          t(
            "Não foi possível trocar para esta branch. Verifique alterações pendentes.",
            "Could not switch to this branch. Check pending changes."
          )
        );
      }
    } catch (e) {
      setSwitchingTo(null);
      setActionError(String(e));
    }
  };

  const handlePullSingleBranch = async (
    e: React.MouseEvent,
    branchName: string
  ) => {
    e.stopPropagation();
    if (busy || switchedOk) return;
    setActionError(null);
    setPullingName(branchName);
    try {
      const res = await onPullBranch(branchName);
      if (res) {
        setPulledOk(branchName);
        window.setTimeout(() => {
          setPulledOk((cur) => (cur === branchName ? null : cur));
        }, 1600);
      }
    } catch (err) {
      setActionError(String(err));
    } finally {
      invalidateBranchesCache(projectDir);
      await loadRepo(false);
      setPullingName(null);
    }
  };

  const branches = useMemo(() => {
    const all = snapshot?.branches || [];
    const q = query.trim().toLowerCase();
    return all
      .filter((b) => !b.name.endsWith("/HEAD"))
      .filter((b) => (!q ? true : b.name.toLowerCase().includes(q)));
  }, [snapshot, query]);

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: -3, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -3, scale: 0.98 }}
      transition={{ duration: 0.1 }}
      className={`absolute ${
        align === "left" ? "left-0" : "right-0"
      } top-[calc(100%+6px)] z-50 w-[min(460px,calc(100vw-32px))] rounded-[14px] border border-[var(--glass-border)] bg-[var(--glass-bg)] shadow-[var(--shadow-popover)] p-[10px] flex flex-col gap-[8px]`}
      style={{ backdropFilter: "blur(8px)" }}
    >
      <div className="relative">
        <Search className="w-[13px] h-[13px] text-[var(--label-secondary)] absolute left-[10px] top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          disabled={busy}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Buscar branch local ou remota…", "Search local or remote branch…")}
          className="w-full h-[32px] pl-[30px] pr-[10px] rounded-[9px] bg-[var(--fill-primary)] border border-[var(--divider)] text-[12px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)] disabled:opacity-60"
          autoFocus
        />
      </div>

      <div className="max-h-[280px] overflow-y-auto flex flex-col gap-[2px]">
        {loading ? (
          <p className="px-[8px] py-[14px] text-center text-[12px] text-[var(--label-secondary)] m-0">
            {t("Carregando branches Git…", "Loading Git branches…")}
          </p>
        ) : !snapshot?.isGitRepo ? (
          <p className="px-[8px] py-[14px] text-center text-[12px] text-[var(--label-secondary)] m-0">
            {t(
              "Nenhum repositório Git encontrado nesta pasta.",
              "No Git repository found in this folder."
            )}
          </p>
        ) : branches.length === 0 ? (
          <p className="px-[8px] py-[14px] text-center text-[12px] text-[var(--label-secondary)] m-0">
            {t("Nenhuma branch correspondente.", "No matching branch.")}
          </p>
        ) : (
          branches.map((b) => {
            const isCur = b.isCurrent || (!b.isRemote && b.name === currentBranch);
            const isSwitchingThis = switchingTo === b.name;
            const isConfirmedThis = switchedOk === b.name;
            const isPullingThis = pullingName === b.name;
            const isPulledThis = pulledOk === b.name;
            const behind = b.behind ?? 0;
            const ahead = b.ahead ?? 0;
            const canPull = b.isRemote || b.hasRemote !== false;

            return (
              <div
                key={`${b.isRemote ? "r" : "l"}-${b.fullName}`}
                className={`group w-full rounded-[8px] border flex items-center gap-[4px] pr-[5px] transition-all duration-150 ${
                  isSwitchingThis || isPullingThis
                    ? "bg-[var(--profile-soft)] border-[var(--profile-border)]"
                    : isConfirmedThis || isPulledThis
                    ? "bg-[rgba(48,209,88,0.14)] border-[rgba(48,209,88,0.45)]"
                    : isCur
                    ? "bg-[var(--fill-primary)] border-transparent"
                    : "border-transparent hover:bg-[var(--fill-hover)]"
                } ${
                  (busy && !isSwitchingThis && !isPullingThis) ||
                  (switchedOk && !isConfirmedThis)
                    ? "opacity-45"
                    : ""
                }`}
              >
                <button
                  type="button"
                  disabled={busy || Boolean(switchedOk)}
                  title={b.name}
                  onClick={() => void handlePickBranch(b.name, isCur)}
                  className="min-w-0 flex-1 px-[9px] py-[7px] text-left cursor-pointer disabled:cursor-default"
                >
                  <div className="flex flex-wrap items-center gap-x-[5px] gap-y-[2px] min-w-0">
                    <span className="text-[12px] leading-[16px] font-mono font-medium text-[var(--label-primary)] break-all">
                      {b.name}
                    </span>
                    {b.isRemote && (
                      <span className="px-[5px] py-[0.5px] rounded bg-[var(--fill-tertiary)] text-[9.5px] text-[var(--label-secondary)] shrink-0">
                        remote
                      </span>
                    )}
                    {!b.isRemote && ahead > 0 && (
                      <span
                        className="inline-flex items-center gap-[1px] px-[4px] py-[0.5px] rounded bg-[var(--fill-tertiary)] text-[9.5px] font-mono text-[var(--label-secondary)] shrink-0"
                        title={t(
                          `${ahead} commit(s) à frente do remoto`,
                          `${ahead} commit(s) ahead of remote`
                        )}
                      >
                        <ArrowUp className="w-[9px] h-[9px]" />
                        {ahead}
                      </span>
                    )}
                  </div>
                  {isSwitchingThis ? (
                    <span className="block text-[10.5px] font-medium text-[var(--profile-ink)] truncate mt-[1px]">
                      {t("Trocando branch e submódulos…", "Switching branch & submodules…")}
                    </span>
                  ) : isPullingThis ? (
                    <span className="block text-[10.5px] font-medium text-[var(--profile-ink)] truncate mt-[1px]">
                      {t("Atualizando branch e submódulos…", "Pulling branch & submodules…")}
                    </span>
                  ) : isConfirmedThis ? (
                    <span className="block text-[10.5px] font-medium text-[var(--green)] truncate mt-[1px]">
                      {t("Branch ativa!", "Branch active!")}
                    </span>
                  ) : isPulledThis ? (
                    <span className="block text-[10.5px] font-medium text-[var(--green)] truncate mt-[1px]">
                      {t("Branch atualizada!", "Branch updated!")}
                    </span>
                  ) : (
                    b.lastCommitShort && (
                      <span className="block text-[10.5px] text-[var(--label-secondary)] truncate">
                        {b.lastCommitShort}
                        {b.lastCommitDate
                          ? ` · ${formatRelativePtBr(b.lastCommitDate, lang)}`
                          : ""}
                      </span>
                    )
                  )}
                </button>

                {canPull && !isSwitchingThis && !isConfirmedThis && (
                  <button
                    type="button"
                    disabled={busy || Boolean(switchedOk)}
                    onClick={(e) => void handlePullSingleBranch(e, b.name)}
                    title={
                      behind > 0
                        ? t(
                            `Fazer pull somente de "${b.name}" (${behind} commit(s) atrás do remoto)`,
                            `Pull only "${b.name}" (${behind} commit(s) behind remote)`
                          )
                        : t(
                            `Fazer pull somente de "${b.name}" do remoto`,
                            `Pull only "${b.name}" from remote`
                          )
                    }
                    className={`h-[24px] px-[7px] rounded-[6px] border text-[10.5px] font-medium flex items-center gap-[3px] shrink-0 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-default ${
                      isPullingThis
                        ? "border-[var(--profile-border)] bg-[var(--profile-soft)] text-[var(--profile-ink)]"
                        : isPulledThis
                        ? "border-[rgba(48,209,88,0.45)] bg-[rgba(48,209,88,0.14)] text-[var(--green)]"
                        : behind > 0
                        ? "border-[rgba(255,214,10,0.45)] bg-[rgba(255,214,10,0.14)] text-[var(--yellow)] hover:bg-[rgba(255,214,10,0.22)]"
                        : "border-transparent bg-transparent text-[var(--label-secondary)] opacity-60 group-hover:opacity-100 group-hover:border-[var(--divider)] group-hover:bg-[var(--fill-primary)] hover:text-[var(--label-primary)]"
                    }`}
                  >
                    {isPullingThis ? (
                      <Loader2 className="w-[11px] h-[11px] animate-spin" />
                    ) : isPulledThis ? (
                      <Check className="w-[11px] h-[11px]" />
                    ) : (
                      <ArrowDown className="w-[11px] h-[11px]" />
                    )}
                    <span>{behind > 0 ? `${behind} · Pull` : "Pull"}</span>
                  </button>
                )}

                {isSwitchingThis ? (
                  <Loader2 className="w-[14px] h-[14px] text-[var(--profile-ink)] animate-spin shrink-0 mr-[3px]" />
                ) : isConfirmedThis ? (
                  <Check className="w-[14px] h-[14px] text-[var(--green)] shrink-0 mr-[3px]" />
                ) : (
                  isCur && (
                    <Check className="w-[14px] h-[14px] text-[var(--green)] shrink-0 mr-[3px]" />
                  )
                )}
              </div>
            );
          })
        )}
      </div>

      {actionError && (
        <div className="rounded-[8px] border border-[rgba(255,69,58,0.4)] bg-[rgba(255,69,58,0.1)] px-[9px] py-[6px] text-[11px] leading-[15px] text-[var(--red)]">
          {actionError}
        </div>
      )}

      <div className="pt-[6px] border-t border-[var(--divider)] flex items-center justify-between gap-[6px]">
        <button
          type="button"
          disabled={fetching || busy || !snapshot?.isGitRepo}
          onClick={() => void handleFetch()}
          className="h-[28px] px-[9px] rounded-[7px] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] border border-[var(--divider)] text-[11.5px] font-medium text-[var(--label-primary)] flex items-center gap-[5px] cursor-pointer disabled:opacity-40"
        >
          <RefreshCw className={`w-[12px] h-[12px] ${fetching ? "animate-spin" : ""}`} />
          {t("Sincronizar", "Fetch")}
        </button>

        {switchingTo ? (
          <span className="text-[11px] font-mono text-[var(--profile-ink)] truncate max-w-[165px]">
            {t("Checkout + submódulos…", "Checkout + submodules…")}
          </span>
        ) : pullingName ? (
          <span className="text-[11px] font-mono text-[var(--profile-ink)] truncate max-w-[165px]">
            {t("Pull + submódulos…", "Pull + submodules…")}
          </span>
        ) : onOpenGitBash ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              onClose();
              onOpenGitBash();
            }}
            className="h-[28px] px-[9px] rounded-[7px] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] border border-[var(--divider)] text-[11.5px] font-medium text-[var(--label-primary)] flex items-center gap-[5px] cursor-pointer disabled:opacity-40"
          >
            <BrandIconGitBash className="w-[12px] h-[12px]" />
            Git Bash
          </button>
        ) : onOpenSourceSettings ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              onClose();
              onOpenSourceSettings();
            }}
            className="h-[28px] px-[9px] rounded-[7px] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] border border-[var(--divider)] text-[11.5px] font-medium text-[var(--label-primary)] flex items-center gap-[5px] cursor-pointer disabled:opacity-40"
          >
            <GitBranch className="w-[12px] h-[12px] text-[var(--cyan)]" />
            {t("Origem Git", "Git Source")}
          </button>
        ) : null}
      </div>
    </motion.div>
  );
};
