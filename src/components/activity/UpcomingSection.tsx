import React from "react";
import { CalendarPlus } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { ForgeButton } from "../ForgeUI";
import { SurfaceRows, SurfaceSection } from "../surface/ForgeSurface";
import { ScheduleRow } from "../schedule/ScheduleRow";

/** Builds that start by themselves. `profileId` null lists the ones of every project. */
export const UpcomingSection: React.FC<{ profileId: string | null }> = ({ profileId }) => {
  const { t } = useI18n();
  const { buildSchedules, openSurface } = useWorkspace();
  const schedules = buildSchedules.schedules.filter(
    (schedule) => profileId === null || schedule.profileIds.includes(profileId)
  );

  return (
    <SurfaceSection
      title={t("Agendadas", "Scheduled")}
      action={
        <ForgeButton
          size="sm"
          onClick={() =>
            openSurface("schedule", {
              profileId: profileId ?? undefined,
              params: { create: true },
              returnTo: "activity",
            })
          }
        >
          <CalendarPlus className="w-[13px] h-[13px]" />
          {t("Agendar", "Schedule")}
        </ForgeButton>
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
