import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useI18n } from "../i18n";
import type { BuildConfiguration } from "../types/models";
import {
  ALL_BUILD_CONFIGURATIONS,
  formatConfigurationsLabel,
} from "../utils/buildConfigurations";

interface ConfigOptionMeta {
  id: BuildConfiguration;
  descPt: string;
  descEn: string;
}

const CONFIG_OPTIONS: readonly ConfigOptionMeta[] = [
  {
    id: "Shipping",
    descPt: "Produção / versão final para jogadores",
    descEn: "Production / final player release",
  },
  {
    id: "Development",
    descPt: "Testes internos com logs e console",
    descEn: "Internal QA with logs & console",
  },
  {
    id: "DebugGame",
    descPt: "Depuração de código C++ do jogo",
    descEn: "Game C++ code debugging",
  },
  {
    id: "Test",
    descPt: "Performance de Shipping + comandos de teste",
    descEn: "Shipping performance + test commands",
  },
];

export interface BuildConfigMultiSelectProps {
  selected: BuildConfiguration[];
  onChange: (next: BuildConfiguration[]) => void;
  disabled?: boolean;
  className?: string;
}

export const BuildConfigMultiSelect: React.FC<BuildConfigMultiSelectProps> = ({
  selected,
  onChange,
  disabled = false,
  className = "",
}) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const effectiveSelected: BuildConfiguration[] =
    selected.length > 0 ? selected : ["Shipping"];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open]);

  const toggleConfig = (cfg: BuildConfiguration) => {
    const isChecked = effectiveSelected.includes(cfg);
    if (isChecked) {
      if (effectiveSelected.length <= 1) return;
      onChange(effectiveSelected.filter((c) => c !== cfg));
    } else {
      const nextSet = new Set([...effectiveSelected, cfg]);
      // Keep canonical Unreal order so queue order and labels stay predictable
      onChange(ALL_BUILD_CONFIGURATIONS.filter((c) => nextSet.has(c)));
    }
  };

  const summaryLabel = formatConfigurationsLabel(effectiveSelected);
  const multiCount = effectiveSelected.length;

  return (
    <div ref={rootRef} className={`relative w-full ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={effectiveSelected.join(" · ")}
        onClick={() => setOpen((v) => !v)}
        className={`h-[var(--density-control-h)] w-full rounded-[12px] border bg-[var(--surface-control)] shadow-[var(--shadow-control)] pl-[var(--density-control-px)] pr-[34px] text-[13px] leading-[16px] text-[var(--label-primary)] outline-none flex items-center justify-between gap-[6px] cursor-pointer transition-colors disabled:opacity-50 ${
          open ? "border-[var(--profile-accent)]" : "border-[var(--border-control)] hover:border-[var(--profile-border)]"
        }`}
      >
        <span className="truncate text-left">{summaryLabel}</span>
        {multiCount > 1 && (
          <span className="px-[5px] py-[1px] rounded-[5px] bg-[var(--profile-tint)] border border-[var(--profile-accent)]/35 text-[10px] font-bold text-[var(--profile-ink)] shrink-0">
            {multiCount}x
          </span>
        )}
        <ChevronDown
          className={`pointer-events-none absolute right-[12px] top-1/2 -translate-y-1/2 w-[15px] h-[15px] text-[var(--label-primary)]/75 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-multiselectable="true"
          className="absolute left-0 right-0 sm:min-w-[260px] top-[calc(100%+5px)] z-50 rounded-[11px] border border-[var(--divider)] bg-[var(--modal-panel)] shadow-xl p-[6px] flex flex-col gap-[3px]"
        >
          <div className="px-[6px] pt-[2px] pb-[4px] flex items-center justify-between gap-[6px] border-b border-[var(--divider)]/70">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--label-secondary)]">
              {t("Selecione 1 ou mais", "Select 1 or more")}
            </span>
            {multiCount > 1 && (
              <span className="text-[10px] font-semibold text-[var(--profile-ink)]">
                {t(`${multiCount} em fila`, `${multiCount} queued`)}
              </span>
            )}
          </div>

          {CONFIG_OPTIONS.map((opt) => {
            const checked = effectiveSelected.includes(opt.id);
            const lockedLast = checked && effectiveSelected.length === 1;
            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={checked}
                disabled={lockedLast}
                title={
                  lockedLast
                    ? t(
                        "Mantenha ao menos 1 configuração selecionada.",
                        "Keep at least 1 configuration selected."
                      )
                    : undefined
                }
                onClick={() => toggleConfig(opt.id)}
                className={`w-full rounded-[8px] px-[8px] py-[6px] flex items-start gap-[8px] text-left transition-colors ${
                  checked
                    ? "bg-[var(--profile-tint)]/75 text-[var(--label-primary)]"
                    : "hover:bg-[var(--fill-hover)] text-[var(--label-primary)]"
                } ${lockedLast ? "cursor-default" : "cursor-pointer"}`}
              >
                <span
                  className={`mt-[1px] w-[15px] h-[15px] rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
                    checked
                      ? "bg-[var(--profile-accent)] border-[var(--profile-accent)] text-[#081018]"
                      : "border-[var(--border-control)] bg-[var(--surface-input)]"
                  } ${lockedLast ? "opacity-65" : ""}`}
                >
                  {checked && <Check className="w-[11px] h-[11px]" strokeWidth={3} />}
                </span>
                <span className="flex flex-col gap-[1px] min-w-0 flex-1">
                  <span className="text-[12px] leading-[15px] font-semibold truncate">
                    {opt.id}
                  </span>
                  <span className="text-[10.5px] leading-[13px] text-[var(--label-secondary)] truncate">
                    {t(opt.descPt, opt.descEn)}
                  </span>
                </span>
              </button>
            );
          })}

          {multiCount > 1 && (
            <div className="mt-[2px] pt-[5px] px-[6px] border-t border-[var(--divider)]/70 text-[10.5px] leading-[14px] text-[var(--label-secondary)]">
              {t(
                `Cada config roda na fila em sequência e gera sua própria pasta e .zip separado.`,
                `Each config runs sequentially in the queue with its own separate folder and .zip.`
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
