import React, { useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildSchedule } from "../../types/automation";
import { formatNextScheduleRun, scheduleTriggerSummary } from "../../utils/automationLabels";
import { configuredProjects } from "../../utils/configuredProjects";
import { ForgeButton, ForgeCallout, ForgeConfirmDialog, ForgeTextField } from "../ForgeUI";
import { SurfaceBody, SurfaceFooter, SurfaceSection } from "../surface/ForgeSurface";
import { duplicateSchedule, toSavedSchedule } from "./scheduleDraft";
import { ScheduleActionField } from "./ScheduleActionField";
import { ScheduleOverridesSection } from "./ScheduleOverridesSection";
import { ScheduleProjectsField } from "./ScheduleProjectsField";
import { ScheduleTriggerField } from "./ScheduleTriggerField";

/** A schedule runs unattended, so it only changes on Save instead of on every keystroke. */
export const ScheduleEditor: React.FC<{
  initial: BuildSchedule;
  onDone: () => void;
}> = ({ initial, onDone }) => {
  const { t } = useI18n();
  const { buildSchedules, profiles } = useWorkspace();
  const projects = configuredProjects(profiles);
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const isNew = draft.id === "";
  const onlyProject =
    draft.profileIds.length === 1
      ? projects.find((profile) => profile.id === draft.profileIds[0])
      : undefined;
  const sequences = onlyProject?.runConfig?.sequences ?? [];
  const patch = (partial: Partial<BuildSchedule>) => setDraft((prev) => ({ ...prev, ...partial }));

  const run = async (action: () => Promise<void>) => {
    setSaving(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (e) {
      setError(String(e));
      setSaving(false);
    }
  };

  return (
    <>
      <SurfaceBody>
        <SurfaceSection title={t("Quando", "When")}>
          <ScheduleTriggerField
            trigger={draft.trigger}
            onChange={(trigger) => patch({ trigger })}
          />
        </SurfaceSection>
        <SurfaceSection title={t("O que rodar", "What to run")}>
          <ScheduleActionField schedule={draft} sequences={sequences} onChange={patch} />
        </SurfaceSection>
        {projects.length > 1 && (
          <SurfaceSection title={t("Projetos", "Projects")}>
            <ScheduleProjectsField
              profiles={projects}
              selectedIds={draft.profileIds}
              onChange={(profileIds) =>
                patch({
                  profileIds,
                  // A sequence belongs to one project, so it can't follow the others.
                  sequenceId: profileIds.join() === draft.profileIds.join() ? draft.sequenceId : null,
                })
              }
            />
          </SurfaceSection>
        )}
        <SurfaceSection title={t("Nome", "Name")}>
          <ForgeTextField
            aria-label={t("Nome", "Name")}
            value={draft.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder={scheduleTriggerSummary(draft.trigger, t, draft.overrides?.branch)}
          />
        </SurfaceSection>
        <ScheduleOverridesSection
          schedule={draft}
          onChange={(overrides) => patch({ overrides })}
        />
        {error && <ForgeCallout tone="red">{error}</ForgeCallout>}
      </SurfaceBody>
      <SurfaceFooter
        note={
          isNew
            ? t("Roda enquanto o app estiver aberto, até na bandeja.", "Runs while the app is open, even in the tray.")
            : formatNextScheduleRun(draft, t)
        }
      >
        {!isNew && (
          <>
            <ForgeButton
              variant="ghost"
              title={t("Duplicar", "Duplicate")}
              onClick={() => setDraft(duplicateSchedule(draft, t))}
            >
              <Copy className="w-[14px] h-[14px]" />
              {t("Duplicar", "Duplicate")}
            </ForgeButton>
            <ForgeButton variant="ghost" onClick={() => setConfirmingDelete(true)}>
              <Trash2 className="w-[14px] h-[14px]" />
              {t("Excluir", "Delete")}
            </ForgeButton>
          </>
        )}
        <ForgeButton
          variant="primary"
          disabled={saving || draft.profileIds.length === 0}
          onClick={() => void run(() => buildSchedules.save(toSavedSchedule(draft, t)))}
        >
          {isNew ? t("Agendar", "Schedule") : t("Salvar", "Save")}
        </ForgeButton>
      </SurfaceFooter>
      <ForgeConfirmDialog
        open={confirmingDelete}
        title={t(`Excluir ${initial.name}?`, `Delete ${initial.name}?`)}
        message={t(
          "As builds deste agendamento param de rodar sozinhas.",
          "The builds of this schedule stop running by themselves."
        )}
        confirmLabel={t("Excluir", "Delete")}
        cancelLabel={t("Cancelar", "Cancel")}
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={() => {
          setConfirmingDelete(false);
          void run(() => buildSchedules.remove(initial.id));
        }}
      />
    </>
  );
};
