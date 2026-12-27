import React, { useEffect, useState } from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useRememberedState } from "../../hooks/useRememberedState";
import { useI18n } from "../../i18n";
import { configuredProjects } from "../../utils/configuredProjects";
import { ForgeSelect } from "../ForgeUI";
import { SurfaceBody } from "../surface/ForgeSurface";
import { HistorySection } from "./HistorySection";
import { QueueSection } from "./QueueSection";
import { UpcomingSection } from "./UpcomingSection";

const ALL_PROJECTS = "all";

/** What will run, what is running and what already ran, in one place. */
export const ActivitySurface: React.FC<SurfaceProps<"activity">> = ({ params }) => {
  const { t } = useI18n();
  const { profiles } = useWorkspace();
  const projects = configuredProjects(profiles);
  const [project, setProject] = useState(params.profileId ?? ALL_PROJECTS);
  const [openEntryId, setOpenEntryId] = useRememberedState<string | null>("activity.entry", null);

  useEffect(() => {
    setProject(params.profileId ?? ALL_PROJECTS);
    if (params.historyEntryId) setOpenEntryId(params.historyEntryId);
  }, [params, setOpenEntryId]);

  const profileId = projects.some((profile) => profile.id === project) ? project : null;

  return (
    <SurfaceBody>
      {projects.length > 1 && (
        <ForgeSelect
          aria-label={t("Projeto", "Project")}
          value={profileId ?? ALL_PROJECTS}
          onChange={(e) => setProject(e.target.value)}
        >
          <option value={ALL_PROJECTS}>{t("Todos os projetos", "All projects")}</option>
          {projects.map((profile) => (
            <option key={profile.id} value={profile.id}>
              {profile.name}
            </option>
          ))}
        </ForgeSelect>
      )}
      <QueueSection />
      <UpcomingSection profileId={profileId} />
      <HistorySection
        profileId={profileId}
        openEntryId={openEntryId}
        focusedEntryId={params.historyEntryId ?? null}
        onOpenEntryChange={setOpenEntryId}
      />
    </SurfaceBody>
  );
};
