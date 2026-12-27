import React, { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useI18n } from "../../i18n";
import type { BuildSchedule, ScheduleBuildOverrides } from "../../types/automation";
import type { BuildConfiguration } from "../../types/models";
import { scheduleOverridesBadges } from "../../utils/automationLabels";
import { ALL_BUILD_CONFIGURATIONS } from "../../utils/buildConfigurations";
import { ForgeButton, ForgeFieldLabel, ForgeSelect, ForgeTextField } from "../ForgeUI";
import { SurfaceAdvanced, SurfaceRows, SurfaceToggleRow } from "../surface/ForgeSurface";
import { scheduleCapabilities } from "./scheduleDraft";
import { useScheduleBranches } from "./useScheduleBranches";

const FOLLOW_PROJECT = "";
const OTHER_BRANCH = "__other__";

/** A yes or no that can also be left to the project. */
const OptionalChoice: React.FC<{
  label: string;
  yes: string;
  no: string;
  value: boolean | null | undefined;
  onChange: (value: boolean | null) => void;
}> = ({ label, yes, no, value, onChange }) => {
  const { t } = useI18n();
  return (
    <ForgeFieldLabel label={label}>
      <ForgeSelect
        aria-label={label}
        value={value == null ? FOLLOW_PROJECT : value ? "yes" : "no"}
        onChange={(e) =>
          onChange(e.target.value === FOLLOW_PROJECT ? null : e.target.value === "yes")
        }
      >
        <option value={FOLLOW_PROJECT}>{t("Igual ao projeto", "Same as the project")}</option>
        <option value="yes">{yes}</option>
        <option value="no">{no}</option>
      </ForgeSelect>
    </ForgeFieldLabel>
  );
};

const BranchField: React.FC<{
  profileIds: readonly string[];
  value: string;
  onChange: (branch: string | null) => void;
}> = ({ profileIds, value, onChange }) => {
  const { t } = useI18n();
  const { catalog, loading, refresh } = useScheduleBranches(profileIds);
  const [typing, setTyping] = useState(false);
  const branches = catalog?.branches ?? [];
  const typed = typing || (value !== "" && catalog !== null && !branches.includes(value));
  const label = t("Branch", "Branch");

  return (
    <ForgeFieldLabel label={label} hint={catalog?.warning ?? undefined}>
      <div className="flex items-center gap-[8px]">
        <ForgeSelect
          aria-label={label}
          value={typed ? OTHER_BRANCH : value}
          onChange={(e) => {
            const other = e.target.value === OTHER_BRANCH;
            setTyping(other);
            if (!other) onChange(e.target.value || null);
          }}
        >
          <option value={FOLLOW_PROJECT}>{t("Igual ao projeto", "Same as the project")}</option>
          {value && !typed && !branches.includes(value) && <option value={value}>{value}</option>}
          {branches.map((branch) => (
            <option key={branch} value={branch}>
              {branch}
            </option>
          ))}
          <option value={OTHER_BRANCH}>{t("Outra…", "Another…")}</option>
        </ForgeSelect>
        <ForgeButton
          disabled={loading || profileIds.length === 0}
          title={t("Buscar branches novas no remoto", "Fetch new branches from the remote")}
          onClick={refresh}
        >
          <RefreshCw className={`w-[14px] h-[14px] ${loading ? "animate-spin" : ""}`} />
          {t("Atualizar", "Refresh")}
        </ForgeButton>
      </div>
      {typed && (
        <ForgeTextField
          aria-label={t("Nome da branch", "Branch name")}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="release/1.0"
        />
      )}
    </ForgeFieldLabel>
  );
};

const STEAM_NONE = "none";
const STEAM_NAMED = "named";

const SteamBranchField: React.FC<{
  value: string | null | undefined;
  onChange: (branch: string | null) => void;
}> = ({ value, onChange }) => {
  const { t } = useI18n();
  const [named, setNamed] = useState(Boolean(value));
  const label = t("Branch da Steam", "Steam branch");
  const choice = value == null ? FOLLOW_PROJECT : named ? STEAM_NAMED : STEAM_NONE;

  return (
    <ForgeFieldLabel label={label}>
      <ForgeSelect
        aria-label={label}
        value={choice}
        onChange={(e) => {
          setNamed(e.target.value === STEAM_NAMED);
          onChange(e.target.value === FOLLOW_PROJECT ? null : "");
        }}
      >
        <option value={FOLLOW_PROJECT}>{t("Igual ao projeto", "Same as the project")}</option>
        <option value={STEAM_NONE}>{t("Só enviar, sem ativar", "Upload only, set nothing live")}</option>
        <option value={STEAM_NAMED}>{t("Outra branch", "Another branch")}</option>
      </ForgeSelect>
      {choice === STEAM_NAMED && (
        <ForgeTextField
          aria-label={t("Nome da branch da Steam", "Steam branch name")}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
          placeholder="nightly"
        />
      )}
    </ForgeFieldLabel>
  );
};

/** What changes only in the scheduled builds. The project keeps its own choices. */
export const ScheduleOverridesSection: React.FC<{
  schedule: BuildSchedule;
  onChange: (overrides: ScheduleBuildOverrides) => void;
}> = ({ schedule, onChange }) => {
  const { t } = useI18n();
  const overrides = schedule.overrides ?? {};
  const can = scheduleCapabilities(schedule);
  const patch = (partial: Partial<ScheduleBuildOverrides>) => onChange({ ...overrides, ...partial });
  const configurationLabel = t("Configuração", "Configuration");

  if (!can.usesBranch && !can.usesSteam) return null;

  return (
    <SurfaceAdvanced
      id="schedule"
      title={t("Mudar só neste agendamento", "Change only in this schedule")}
      summary={
        scheduleOverridesBadges(schedule.overrides, t).join(" · ") ||
        t("Igual ao projeto", "Same as the project")
      }
    >
      {can.usesBranch && (
        <BranchField
          profileIds={schedule.profileIds}
          value={overrides.branch ?? ""}
          onChange={(branch) => patch({ branch })}
        />
      )}
      {(can.usesUnreal || can.usesSteam) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-[14px] items-start">
          {can.usesUnreal && (
            <ForgeFieldLabel label={configurationLabel}>
              <ForgeSelect
                aria-label={configurationLabel}
                value={overrides.configuration ?? FOLLOW_PROJECT}
                onChange={(e) =>
                  patch({ configuration: (e.target.value || null) as BuildConfiguration | null })
                }
              >
                <option value={FOLLOW_PROJECT}>
                  {t("Igual ao projeto", "Same as the project")}
                </option>
                {ALL_BUILD_CONFIGURATIONS.map((configuration) => (
                  <option key={configuration} value={configuration}>
                    {configuration}
                  </option>
                ))}
              </ForgeSelect>
            </ForgeFieldLabel>
          )}
          {can.packages && (
            <>
              <OptionalChoice
                label={t("Cook", "Cook")}
                yes={t("Do zero", "From scratch")}
                no={t("Aproveitar o anterior", "Reuse the previous one")}
                value={overrides.cleanBuild}
                onChange={(cleanBuild) => patch({ cleanBuild })}
              />
              <OptionalChoice
                label="ZIP"
                yes={t("Gerar", "Create")}
                no={t("Não gerar", "Do not create")}
                value={overrides.createZip}
                onChange={(createZip) => patch({ createZip })}
              />
            </>
          )}
          {can.usesSteam && (
            <>
              <SteamBranchField
                value={overrides.steamLiveBranch}
                onChange={(steamLiveBranch) => patch({ steamLiveBranch })}
              />
              <OptionalChoice
                label={t("Envio para a Steam", "Steam upload")}
                yes={t("Só simular", "Dry run")}
                no={t("Enviar de verdade", "Real upload")}
                value={overrides.steamPreviewOnly}
                onChange={(steamPreviewOnly) => patch({ steamPreviewOnly })}
              />
            </>
          )}
        </div>
      )}
      {can.usesBranch && schedule.trigger.kind !== "git_commit" && (
        <SurfaceRows>
          <SurfaceToggleRow
            label={t("Pular se não houver commit novo", "Skip when there is no new commit")}
            checked={Boolean(overrides.onlyIfNewCommits)}
            onChange={(onlyIfNewCommits) => patch({ onlyIfNewCommits })}
          />
        </SurfaceRows>
      )}
    </SurfaceAdvanced>
  );
};
