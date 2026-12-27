import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown } from "lucide-react";
import { PREMIUM_EASE } from "../MotionPrimitives";
import { useI18n } from "../../i18n";
import type { TrayProfileSummary } from "../../types/models";
import { getAccentMeta } from "../../utils/format";

const AccentDot: React.FC<{ accent: TrayProfileSummary["accentColor"]; size: number }> = ({
  accent,
  size,
}) => {
  const meta = getAccentMeta(accent);
  return (
    <span
      className="rounded-full shrink-0"
      style={{
        width: size,
        height: size,
        backgroundImage: `linear-gradient(135deg, ${meta.hex}, ${meta.hexEnd})`,
      }}
    />
  );
};

function describeProfile(profile: TrayProfileSummary): string {
  const steam = profile.steamBranchLabel ? `Steam → ${profile.steamBranchLabel}` : "Steam";
  return `${profile.configuration} · ${profile.engineLabel || "UE"} · ${steam}`;
}

export const TrayProfilePicker: React.FC<{
  activeProfile: TrayProfileSummary | null;
  profiles: TrayProfileSummary[];
  open: boolean;
  locked: boolean;
  onToggle: () => void;
  onSelect: (profileId: string) => void;
}> = ({ activeProfile, profiles, open, locked, onToggle, onSelect }) => {
  const { t } = useI18n();
  const canSwitch = !locked && profiles.length > 1;

  return (
    <div className="flex flex-col gap-[4px]">
      <button
        type="button"
        disabled={!canSwitch}
        onClick={onToggle}
        title={
          locked
            ? t("Aguarde a execução terminar para trocar de perfil", "Wait for the run to finish to switch profiles")
            : undefined
        }
        className="w-full rounded-[9px] border border-solid forge-card-highlighted px-[10px] py-[7px] flex items-center gap-[8px] text-left cursor-pointer disabled:cursor-default"
      >
        {activeProfile && <AccentDot accent={activeProfile.accentColor} size={8} />}
        <span className="flex-1 min-w-0 flex flex-col gap-[1px]">
          <span className="text-[12px] leading-[15px] font-semibold text-[var(--label-primary)] truncate">
            {activeProfile ? activeProfile.name : t("Nenhum perfil selecionado", "No profile selected")}
          </span>
          <span className="text-[11px] leading-[13px] text-[var(--label-secondary)] truncate">
            {activeProfile
              ? describeProfile(activeProfile)
              : t("Configure um projeto no aplicativo", "Configure a project in the app")}
          </span>
        </span>
        {activeProfile && (
          <span className="text-[11px] leading-[14px] font-medium text-[var(--profile-ink)] tabular-nums shrink-0">
            #{activeProfile.buildNumber}
          </span>
        )}
        {canSwitch && (
          <ChevronDown
            className={`w-[13px] h-[13px] text-[var(--label-secondary)] shrink-0 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        )}
      </button>

      <AnimatePresence initial={false}>
        {open && canSwitch && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.16, ease: PREMIUM_EASE }}
            className="overflow-hidden"
          >
            <div className="bg-[var(--fill-primary)] border border-[var(--divider)] rounded-[9px] p-[3px] flex flex-col gap-[1px] max-h-[156px] overflow-y-auto">
              {profiles.map((profile) => {
                const active = profile.id === activeProfile?.id;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => onSelect(profile.id)}
                    className={`w-full h-[28px] flex items-center gap-[8px] px-[8px] rounded-[6px] text-left cursor-pointer transition-colors ${
                      active ? "bg-[var(--profile-tint)]" : "hover:bg-[var(--fill-hover)]"
                    }`}
                  >
                    <AccentDot accent={profile.accentColor} size={7} />
                    <span className="flex-1 min-w-0 text-[12px] leading-[14px] font-medium text-[var(--label-primary)] truncate">
                      {profile.name}
                    </span>
                    <span className="text-[10.5px] leading-[13px] text-[var(--label-secondary)] shrink-0">
                      {profile.configuration}
                    </span>
                    {active && <Check className="w-[12px] h-[12px] text-[var(--profile-ink)] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
