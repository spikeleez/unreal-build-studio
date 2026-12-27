import React from "react";
import { CircleCheck, CircleX, Cpu, X } from "lucide-react";
import { useI18n } from "../../i18n";
import type { CppCompileProgressEvent } from "../../types/models";
import { ForgeIconButton } from "../ForgeIconButton";

/** C++ builds for the editor run beside the pipeline, so they get their own line in the card. */
export const CppCompileStrip: React.FC<{
  compile: CppCompileProgressEvent;
  onDismiss: () => void;
}> = ({ compile, onDismiss }) => {
  const { t } = useI18n();
  const failed = compile.done && !compile.ok;
  const title = !compile.done
    ? t("Compilando C++", "Compiling C++")
    : compile.ok
      ? t("C++ compilado", "C++ compiled")
      : t("C++ não compilou", "C++ failed to compile");

  return (
    <div className="flex flex-col gap-[6px] rounded-[10px] bg-[var(--fill-primary)] px-[11px] py-[8px]">
      <div className="flex items-center gap-[8px] min-w-0 min-h-[18px]">
        <span
          className={`shrink-0 ${
            failed
              ? "text-[var(--red)]"
              : compile.done
                ? "text-[var(--green)]"
                : "text-[var(--profile-ink)]"
          }`}
        >
          {failed ? (
            <CircleX className="w-[14px] h-[14px]" />
          ) : compile.done ? (
            <CircleCheck className="w-[14px] h-[14px]" />
          ) : (
            <Cpu className="w-[14px] h-[14px]" />
          )}
        </span>
        <span className="shrink-0 text-[12px] leading-[16px] font-medium text-[var(--label-primary)]">
          {title}
        </span>
        <span
          title={compile.error ?? compile.message}
          className="min-w-0 flex-1 truncate text-[11.5px] leading-[15px] text-[var(--label-secondary)]"
        >
          {compile.error ?? compile.message}
        </span>
        {compile.done && (
          <ForgeIconButton size="sm" label={t("Dispensar", "Dismiss")} onClick={onDismiss}>
            <X className="w-[13px] h-[13px]" />
          </ForgeIconButton>
        )}
      </div>
      {!compile.done && (
        <div className="h-[3px] rounded-full bg-[var(--fill-hover)] overflow-hidden">
          <div
            className="h-full rounded-full forge-progress-gradient transition-[width] duration-300 ease-out"
            style={{ width: `${Math.max(4, Math.min(100, compile.percent))}%` }}
          />
        </div>
      )}
    </div>
  );
};
