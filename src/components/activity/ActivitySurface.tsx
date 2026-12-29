import React, { useEffect, useState } from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useRememberedState } from "../../hooks/useRememberedState";
import { useI18n } from "../../i18n";
import { ForgeSelect } from "../ForgeUI";
import { SurfaceBody } from "../surface/ForgeSurface";
import { HistorySection } from "./HistorySection";
import { QueueSection } from "./QueueSection";
import { UpcomingSection } from "./UpcomingSection";

const ALL_PROJECTS = "all";

/** What will run, what is running and what already ran, in one place. */
export const ActivitySurface: React.FC<SurfaceProps<"activity">> = ({ params }) => {
  const { t } = useI18n();
  const { hubPlugins, hubProjects } = useWorkspace();
  const [project, setProject] = useState(params.profileId ?? ALL_PROJECTS);
  const [openEntryId, setOpenEntryId] = useRememberedState<string | null>("activity.entry", null);

  useEffect(() => {
    setProject(params.profileId ?? ALL_PROJECTS);
    if (params.historyEntryId) setOpenEntryId(params.historyEntryId);
  }, [params, setOpenEntryId]);

  const isPlugin = hubPlugins.some((item) => item.plugin.id === project);
  const isProject = hubProjects.some((item) => item.profile.id === project);
  const profileId = isPlugin || isProject ? project : null;

  return (
    <SurfaceBody>
      {hubProjects.length + hubPlugins.length > 1 && (
        <ForgeSelect
          aria-label={t("Projeto", "Project")}
          value={profileId ?? ALL_PROJECTS}
          onChange={(e) => setProject(e.target.value)}
        >
          <option value={ALL_PROJECTS}>{t("Todos os projetos", "All projects")}</option>
          {hubProjects.map((item) => (
            <option key={item.profile.id} value={item.profile.id}>
              {item.displayName}
            </option>
          ))}
          {hubPlugins.length > 0 && (
            <optgroup label="Plugins">
              {hubPlugins.map((item) => (
                <option key={item.plugin.id} value={item.plugin.id}>
                  {item.displayName}
                </option>
              ))}
            </optgroup>
          )}
        </ForgeSelect>
      )}
      <QueueSection />
      {!isPlugin && <UpcomingSection profileId={profileId} />}
      <HistorySection
        profileId={profileId}
        openEntryId={openEntryId}
        focusedEntryId={params.historyEntryId ?? null}
        onOpenEntryChange={setOpenEntryId}
      />
    </SurfaceBody>
  );
};
