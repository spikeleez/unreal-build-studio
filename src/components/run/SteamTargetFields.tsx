import React, { useState } from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildProfile, SteamDepotConfig } from "../../types/models";
import { knownSteamBranches, resolveDepotIds } from "../../utils/buildSteps";
import { isDefaultSteamBranch } from "../../utils/steamBranch";
import { ForgeCheckbox, ForgeFieldLabel } from "../ForgeUI";
import type { StepFieldsProps } from "./BuildTargetFields";
import { ChoicePills } from "./ChoicePills";
import { SteamDefaultPublishField } from "./SteamDefaultPublishField";

const MAX_LISTED_BRANCHES = 6;

function depotName({ label, depotId }: SteamDepotConfig): string {
  return [label.trim(), depotId.trim()].filter(Boolean).join(" · ") || "Depot";
}

const NewBranchField: React.FC<{ onCommit: (branch: string) => void }> = ({ onCommit }) => {
  const { t } = useI18n();
  const [draft, setDraft] = useState("");
  const label = t("Outra branch", "Another branch");

  const commit = () => {
    const branch = draft.trim();
    if (branch) onCommit(branch);
    setDraft("");
  };

  return (
    <input
      value={draft}
      aria-label={label}
      placeholder={label}
      spellCheck={false}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        commit();
      }}
      className="h-[30px] w-[112px] rounded-[9px] border border-dashed border-[var(--divider-strong)] bg-transparent px-[10px] text-[12px] leading-[16px] text-[var(--label-primary)] placeholder:text-[var(--label-secondary)] outline-none focus:border-[var(--profile-accent)] focus:border-solid transition-colors"
    />
  );
};

interface SteamTargetFieldsProps extends StepFieldsProps {
  profile: BuildProfile;
  /** Opens the Steam surface, leaving the place where the fields are. */
  onOpenSteam: () => void;
}

/** Where a step goes on Steam: the branch and the depots. */
export const SteamTargetFields: React.FC<SteamTargetFieldsProps> = ({
  profile,
  step,
  onChange,
  onOpenSteam,
}) => {
  const { t } = useI18n();
  const { history } = useWorkspace();
  const { depots } = profile.steamConfig;
  const depotIds = resolveDepotIds(profile, step);
  const branchText = t("Branch na Steam", "Steam branch");

  const known = knownSteamBranches(profile, history);
  const listed = known.slice(0, MAX_LISTED_BRANCHES);
  if (step.steamBranch && !listed.includes(step.steamBranch)) {
    listed.push(step.steamBranch);
  }

  const toggleDepot = (depotId: string, selected: boolean) => {
    const next = selected ? [...depotIds, depotId] : depotIds.filter((id) => id !== depotId);
    if (next.length > 0) onChange({ steamDepotIds: next });
  };

  return (
    <>
      <ForgeFieldLabel label={branchText}>
        <ChoicePills
          label={branchText}
          value={step.steamBranch}
          onChange={(steamBranch) => onChange({ steamBranch })}
          options={[
            ...listed.map((branch) => ({ id: branch, label: branch })),
            {
              id: "",
              label: t("Nenhuma", "None"),
              title: t(
                "Envia a build sem colocá-la em nenhuma branch.",
                "Uploads the build without putting it on any branch."
              ),
            },
          ]}
        >
          <NewBranchField onCommit={(steamBranch) => onChange({ steamBranch })} />
        </ChoicePills>
        {isDefaultSteamBranch(step.steamBranch) && (
          <SteamDefaultPublishField appId={profile.steamConfig.appId} />
        )}
      </ForgeFieldLabel>

      <div className="flex flex-col gap-[8px]">
        <div className="flex items-center justify-between gap-[10px]">
          <span className="text-[12px] leading-[15px] font-semibold text-[var(--label-secondary)]">
            Depots
          </span>
          <button
            type="button"
            onClick={onOpenSteam}
            className="rounded-[5px] text-[12px] leading-[15px] font-medium text-[var(--profile-ink)] hover:underline underline-offset-[3px] cursor-pointer"
          >
            {t("Configurar", "Configure")}
          </button>
        </div>
        {depots.length === 1 && (
          <span className="text-[13px] leading-[18px] text-[var(--label-primary)]">
            {depotName(depots[0])}
          </span>
        )}
        {depots.length > 1 &&
          depots.map((depot) => (
            <ForgeCheckbox
              key={depot.id}
              checked={depotIds.includes(depot.id)}
              disabled={depotIds.length === 1 && depotIds[0] === depot.id}
              onChange={(selected) => toggleDepot(depot.id, selected)}
              label={depotName(depot)}
            />
          ))}
        {depots.length === 0 && (
          <span className="text-[12px] leading-[16px] text-[var(--label-secondary)]">
            {t("Nenhum depot configurado ainda.", "No depots configured yet.")}
          </span>
        )}
      </div>
    </>
  );
};
