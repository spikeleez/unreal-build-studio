import React from "react";
import { Loader2 } from "lucide-react";
import { useBuildCopy } from "../../app/hooks/useBuildCopy";
import { useI18n } from "../../i18n";
import { formatBytes } from "../../utils/format";
import { ForgeSegmentedControl } from "../ForgeSegmentedControl";

export interface PullQuestionProps {
  profileId: string;
  pulls: boolean;
  /** Builds in the project folder instead of the separate one. */
  inPlace: boolean;
  hasPendingFiles: boolean;
  openBranch: string | null;
  /** Null when the branch is already open. */
  onOpenBranch: (() => void) | null;
  opening: boolean;
  onAnswer: (pull: boolean) => void;
  ref?: React.Ref<HTMLDivElement>;
}

type Answer = "yes" | "no";

const HINT = "m-0 text-[11.5px] leading-[15px] [overflow-wrap:anywhere]";

const SeparateFolderHint: React.FC<{ profileId: string; openBranch: string | null }> = ({
  profileId,
  openBranch,
}) => {
  const { t, lang } = useI18n();
  const { copy } = useBuildCopy(profileId);

  if (copy && !copy.hasRoom) {
    return (
      <p className={`${HINT} text-[var(--yellow)]`}>
        {t(
          `Falta espaço para a cópia do projeto: ${formatBytes(copy.sizeBytes, lang)} em ${copy.path}, com ${formatBytes(copy.freeBytes, lang)} livres.`,
          `Not enough room for the project copy: ${formatBytes(copy.sizeBytes, lang)} in ${copy.path}, with ${formatBytes(copy.freeBytes, lang)} free.`
        )}
      </p>
    );
  }
  return (
    <p className={`${HINT} text-[var(--label-secondary)]`}>
      {openBranch
        ? t(
            `Gera em uma cópia. A sua pasta continua na ${openBranch}.`,
            `Builds in a copy. Your folder stays on ${openBranch}.`
          )
        : t("Gera em uma cópia. A sua pasta não muda.", "Builds in a copy. Your folder does not change.")}
      {copy &&
        !copy.exists &&
        ` ${t(
          `A primeira vez cria a cópia, com ${formatBytes(copy.sizeBytes, lang)}.`,
          `The first time creates the copy, ${formatBytes(copy.sizeBytes, lang)}.`
        )}`}
    </p>
  );
};

/** What the chosen branch still needs to know, asked right where it was clicked. */
export const PullQuestion: React.FC<PullQuestionProps> = ({
  profileId,
  pulls,
  inPlace,
  hasPendingFiles,
  openBranch,
  onOpenBranch,
  opening,
  onAnswer,
  ref,
}) => {
  const { t } = useI18n();
  const question = t("Fazer pull antes da build?", "Pull before the build?");

  return (
    <div ref={ref} className="px-[10px] pb-[10px] flex flex-col gap-[8px]">
      <div className="flex items-center justify-between gap-[12px]">
        <span className="min-w-0 text-[12.5px] leading-[16px] text-[var(--label-primary)]">
          {question}
        </span>
        <ForgeSegmentedControl<Answer>
          layoutId={`pull-before-build-${profileId}`}
          label={question}
          className="!h-[32px] w-[132px] shrink-0"
          options={[
            { id: "yes", label: t("Sim", "Yes") },
            { id: "no", label: t("Não", "No") },
          ]}
          value={pulls ? "yes" : "no"}
          onChange={(answer) => onAnswer(answer === "yes")}
        />
      </div>
      {!inPlace && <SeparateFolderHint profileId={profileId} openBranch={openBranch} />}
      {inPlace && hasPendingFiles && (
        <p className={`${HINT} text-[var(--label-secondary)]`}>
          {t(
            "O que você ainda não commitou entra na build.",
            "What you have not committed yet goes into the build."
          )}
        </p>
      )}
      {onOpenBranch && (
        <button
          type="button"
          disabled={opening}
          onClick={onOpenBranch}
          className="self-start inline-flex items-center gap-[5px] text-[11.5px] leading-[15px] font-medium text-[var(--profile-ink)] hover:underline cursor-pointer disabled:opacity-60 disabled:cursor-default"
        >
          {opening && <Loader2 className="w-[11px] h-[11px] animate-spin" />}
          {t("Abrir esta branch na minha pasta", "Open this branch in my folder")}
        </button>
      )}
    </div>
  );
};
