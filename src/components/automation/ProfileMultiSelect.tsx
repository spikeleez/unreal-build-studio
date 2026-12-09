import React from "react";
import { useI18n } from "../../i18n";
import type { BuildProfile } from "../../types/models";
import { getAccentMeta } from "../../utils/format";

export const ProfileMultiSelect: React.FC<{
  profiles: BuildProfile[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}> = ({ profiles, selectedIds, onChange }) => {
  const { t } = useI18n();

  if (profiles.length === 0) {
    return (
      <span className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
        {t("Nenhum projeto adicionado ainda.", "No projects added yet.")}
      </span>
    );
  }

  const toggle = (id: string) =>
    onChange(
      selectedIds.includes(id) ? selectedIds.filter((s) => s !== id) : [...selectedIds, id]
    );

  return (
    <div className="flex flex-wrap gap-[8px]">
      {profiles.map((profile) => {
        const selected = selectedIds.includes(profile.id);
        return (
          <button
            key={profile.id}
            type="button"
            onClick={() => toggle(profile.id)}
            className={`inline-flex h-[32px] items-center gap-[8px] rounded-[10px] border px-[12px] text-[12px] leading-[15px] font-semibold cursor-pointer transition-colors ${
              selected
                ? "forge-tab-active text-[var(--profile-ink)] border-transparent"
                : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--label-primary)] hover:bg-[var(--surface-control-hover)]"
            }`}
          >
            <span
              className="h-[8px] w-[8px] rounded-full shrink-0"
              style={{ background: getAccentMeta(profile.accentColor).hex }}
            />
            {profile.name}
          </button>
        );
      })}
    </div>
  );
};
