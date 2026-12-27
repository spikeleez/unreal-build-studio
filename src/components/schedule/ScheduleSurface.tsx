import React, { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useProjectName } from "../../app/hooks/useProjectName";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useI18n } from "../../i18n";
import type { BuildSchedule } from "../../types/automation";
import { ForgeButton } from "../ForgeUI";
import { SurfaceBody, SurfaceRows, SurfaceSection } from "../surface/ForgeSurface";
import { createSchedule } from "./scheduleDraft";
import { ScheduleEditor } from "./ScheduleEditor";
import { ScheduleRow } from "./ScheduleRow";

/** Starts on the schedules of the project, or right on a new one when it has none. */
export const ScheduleSurface: React.FC<SurfaceProps<"schedule">> = ({ params }) => {
  const { t } = useI18n();
  const { buildSchedules, closeSurface, profile } = useWorkspace();
  const projectName = useProjectName();
  const ofProject = buildSchedules.schedules.filter((schedule) =>
    schedule.profileIds.includes(profile.id)
  );
  const requested = buildSchedules.schedules.find((schedule) => schedule.id === params.scheduleId);
  const startsOnList = !requested && !params.create && ofProject.length > 0;
  const [editing, setEditing] = useState<BuildSchedule | null>(() =>
    startsOnList ? null : requested ?? createSchedule(profile)
  );

  if (editing) {
    return (
      <ScheduleEditor
        key={editing.id}
        initial={editing}
        onDone={startsOnList ? () => setEditing(null) : closeSurface}
      />
    );
  }

  return (
    <SurfaceBody>
      <SurfaceSection
        title={projectName(profile.id, profile.name)}
        action={
          <ForgeButton size="sm" onClick={() => setEditing(createSchedule(profile))}>
            <CalendarPlus className="w-[13px] h-[13px]" />
            {t("Novo agendamento", "New schedule")}
          </ForgeButton>
        }
      >
        <SurfaceRows>
          {ofProject.map((schedule) => (
            <ScheduleRow
              key={schedule.id}
              schedule={schedule}
              onOpen={() => setEditing(schedule)}
            />
          ))}
        </SurfaceRows>
      </SurfaceSection>
    </SurfaceBody>
  );
};
