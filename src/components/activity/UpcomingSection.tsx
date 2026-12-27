import React from "react";
import { CalendarPlus } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { configuredProjects, isConfiguredProject } from "../../utils/configuredProjects";
import { ForgeButton } from "../ForgeUI";
import { SurfaceRows, SurfaceSection } from "../surface/ForgeSurface";
import { ScheduleRow } from "../schedule/ScheduleRow";

/** Builds that start by themselves. `profileId` null lists the ones of every project. */
export const UpcomingSection: React.FC<{ profileId: string | null }> = ({ profileId }) => {
  const { t } = useI18n();
  const { buildSchedules, openSurface, profile, profiles } = useWorkspace();
  const schedules = buildSchedules.schedules.filter(
    (schedule) => profileId === null || schedule.profileIds.includes(profileId)
  );
  const newScheduleProjectId =
    profileId ?? (isConfiguredProject(profile) ? profile.id : configuredProjects(profiles)[0]?.id);

  if (!newScheduleProjectId && schedules.length === 0) return null;

  return (
    <SurfaceSection
      title={t("Agendadas", "Scheduled")}
      action={
        newScheduleProjectId && (
          <ForgeButton
            size="sm"
            onClick={() =>
              openSurface("schedule", {
                profileId: newScheduleProjectId,
                params: { create: true },
                returnTo: "activity",
              })
            }
          >
            <CalendarPlus className="w-[13px] h-[13px]" />
            {t("Agendar", "Schedule")}
          </ForgeButton>
        )
      }
    >
      {schedules.length > 0 && (
        <SurfaceRows>
          {schedules.map((schedule) => (
            <ScheduleRow
              key={schedule.id}
              schedule={schedule}
              onOpen={() =>
                openSurface("schedule", {
                  params: { scheduleId: schedule.id },
                  returnTo: "activity",
                })
              }
            />
          ))}
        </SurfaceRows>
      )}
    </SurfaceSection>
  );
};
