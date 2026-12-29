import React, { useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { versionsApi } from "../../api/versions";
import { useI18n } from "../../i18n";
import type { BuildProfile } from "../../types/models";
import type { VersionChoice, VersionOutlook, VersionPreview } from "../../types/versions";
import { formatRelativePtBr } from "../../utils/format";
import {
  authorsOfTwinBuilds,
  buildsOfLastVersion,
  describeKnownBuild,
  listPackages,
} from "../../utils/knownBuilds";
import { ForgeButton } from "../ForgeUI";

export interface VersionPickerProps {
  profile: BuildProfile;
  outlook: VersionOutlook;
  refreshing: boolean;
  choice: VersionChoice | null;
  /** Null goes back to the next version. */
  onPick: (choice: VersionChoice | null) => void;
  onOpenRules: () => void;
}

const VersionOption: React.FC<{
  title: string;
  version: string;
  hint?: string;
  selected: boolean;
  onSelect: () => void;
}> = ({ title, version, hint, selected, onSelect }) => (
  <button
    type="button"
    role="radio"
    aria-checked={selected}
    onClick={onSelect}
    className={`w-full rounded-[9px] px-[10px] py-[8px] flex items-start gap-[10px] text-left cursor-pointer outline-none transition-colors focus-visible:bg-[var(--fill-hover)] ${
      selected ? "bg-[var(--fill-selected)]" : "hover:bg-[var(--fill-hover)]"
    }`}
  >
    <span className="min-w-0 flex-1 flex flex-col gap-[2px]">
      <span className="flex items-baseline justify-between gap-[12px] min-w-0">
        <span className="shrink-0 text-[12.5px] leading-[16px] font-medium text-[var(--label-primary)]">
          {title}
        </span>
        <span className="min-w-0 truncate text-[12.5px] leading-[16px] font-semibold tabular-nums text-[var(--label-primary)]">
          {version}
        </span>
      </span>
      {hint && (
        <span className="text-[11.5px] leading-[15px] text-[var(--label-secondary)]">{hint}</span>
      )}
    </span>
    <Check
      className={`mt-[1px] w-[14px] h-[14px] shrink-0 text-[var(--profile-ink)] ${
        selected ? "opacity-100" : "opacity-0"
      }`}
    />
  </button>
);

interface TypedVersion {
  preview: VersionPreview | null;
  error: string | null;
}

const NOTHING_TYPED: TypedVersion = { preview: null, error: null };

/** Checks a typed version against every known build while the person types. */
function useTypedVersion(profile: BuildProfile, typed: string): TypedVersion {
  const [checked, setChecked] = useState<TypedVersion>(NOTHING_TYPED);

  useEffect(() => {
    const version = typed.trim();
    if (!version) {
      setChecked(NOTHING_TYPED);
      return;
    }
    let disposed = false;
    const timer = window.setTimeout(() => {
      versionsApi
        .preview(profile, { kind: "exact", version })
        .then((preview) => !disposed && setChecked({ preview, error: null }))
        .catch((error: unknown) => !disposed && setChecked({ preview: null, error: String(error) }));
    }, 180);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [profile, typed]);

  return checked;
}

/** Next version, the last one again, or one typed by hand. */
export const VersionPicker: React.FC<VersionPickerProps> = ({
  profile,
  outlook,
  refreshing,
  choice,
  onPick,
  onOpenRules,
}) => {
  const { t, lang } = useI18n();
  const { last, next, shared } = outlook;
  const chosen = choice?.kind === "exact" ? choice.version : null;
  const isCustom = chosen !== null && chosen !== last?.version;
  const [typed, setTyped] = useState(isCustom ? chosen : "");
  const { preview, error } = useTypedVersion(profile, typed);
  const optionsRef = useRef<HTMLDivElement>(null);
  const typedRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const selected = optionsRef.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    (selected ?? typedRef.current)?.focus({ preventScroll: true });
  }, []);

  const existsAs = (packages: string) =>
    t(
      `Já existe em ${packages}. Gerar a mesma configuração substitui a build.`,
      `Already exists in ${packages}. Building the same configuration replaces it.`
    );
  const lastPackages = listPackages(buildsOfLastVersion(outlook));
  const typedPackages = preview?.existing.length ? listPackages(preview.existing) : "";

  const useTyped = () => {
    if (preview) onPick({ kind: "exact", version: preview.version });
  };

  const twinAuthors = authorsOfTwinBuilds(outlook).join(", ");
  const checkedAgo = shared.checkedAt ? formatRelativePtBr(shared.checkedAt, lang) : null;

  return (
    <div className="flex flex-col gap-[8px]">
      <div
        ref={optionsRef}
        role="radiogroup"
        aria-label={t("Versão da build", "Build version")}
        className="flex flex-col gap-[2px]"
      >
        <VersionOption
          title={t("Próxima", "Next")}
          version={next}
          selected={chosen === null}
          onSelect={() => onPick(null)}
        />
        {last && (
          <VersionOption
            title={t("A mesma de novo", "Same again")}
            version={last.version}
            hint={lastPackages ? existsAs(lastPackages) : undefined}
            selected={chosen === last.version}
            onSelect={() => onPick({ kind: "exact", version: last.version })}
          />
        )}
      </div>

      <form
        className="px-[4px] flex flex-col gap-[6px]"
        onSubmit={(e) => {
          e.preventDefault();
          useTyped();
        }}
      >
        <div
          className={`h-[34px] rounded-[9px] border bg-[var(--surface-input)] pl-[10px] pr-[4px] flex items-center gap-[8px] transition-colors focus-within:border-[var(--profile-accent)] ${
            isCustom ? "border-[var(--divider-strong)]" : "border-[var(--border-control)]"
          }`}
        >
          <input
            ref={typedRef}
            type="text"
            value={typed}
            spellCheck={false}
            aria-label={t("Outra versão", "Another version")}
            aria-invalid={Boolean(error)}
            placeholder={t(`Outra versão, como ${next}`, `Another version, like ${next}`)}
            onChange={(e) => setTyped(e.target.value)}
            className="flex-1 min-w-0 bg-transparent text-[12.5px] leading-[16px] tabular-nums text-[var(--label-primary)] placeholder:text-[var(--label-secondary)]/70 outline-none"
          />
          {typed.trim() && (
            <ForgeButton type="submit" size="sm" disabled={!preview} className="!h-[26px] !rounded-[7px]">
              {t("Usar", "Use")}
            </ForgeButton>
          )}
        </div>
        {error && (
          <p role="alert" className="m-0 text-[11.5px] leading-[15px] text-[var(--red)]">
            {error}
          </p>
        )}
        {typedPackages && (
          <p className="m-0 text-[11.5px] leading-[15px] text-[var(--yellow)]">
            {existsAs(typedPackages)}
          </p>
        )}
      </form>

      <div className="border-t border-[var(--divider)] pt-[8px] px-[4px] flex items-end justify-between gap-[12px]">
        <div className="min-w-0 flex flex-col gap-[2px] text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
          <span className="[overflow-wrap:anywhere]">
            {last
              ? t(
                  `Última: ${last.version} · ${describeKnownBuild(last, t, lang)}`,
                  `Last: ${last.version} · ${describeKnownBuild(last, t, lang)}`
                )
              : t("Ainda sem builds.", "No builds yet.")}
          </span>
          {last && twinAuthors && (
            <span className="text-[var(--yellow)]">
              {t(
                `${last.version} também foi gerada por ${twinAuthors}.`,
                `${last.version} was also built by ${twinAuthors}.`
              )}
            </span>
          )}
          {refreshing ? (
            <span className="flex items-center gap-[5px]">
              <Loader2 className="w-[11px] h-[11px] animate-spin" />
              {t("Conferindo no Google Drive", "Checking Google Drive")}
            </span>
          ) : (
            shared.state === "offline" && (
              <span className="text-[var(--yellow)]" title={shared.error ?? undefined}>
                {checkedAgo
                  ? t(
                      `Sem resposta do Google Drive. Conferido ${checkedAgo}.`,
                      `Google Drive did not answer. Checked ${checkedAgo}.`
                    )
                  : t(
                      "Sem resposta do Google Drive. Só conta as builds deste PC.",
                      "Google Drive did not answer. Only builds from this PC count."
                    )}
              </span>
            )
          )}
        </div>
        <button
          type="button"
          onClick={onOpenRules}
          className="shrink-0 text-[11.5px] leading-[15px] font-medium text-[var(--profile-ink)] hover:underline cursor-pointer"
        >
          {t("Formato", "Format")}
        </button>
      </div>
    </div>
  );
};
