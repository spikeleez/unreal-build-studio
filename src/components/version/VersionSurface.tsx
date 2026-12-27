import React from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { ProjectVersionPanel } from "../projectPage/ProjectVersionPanel";
import { SurfaceBody } from "../surface/ForgeSurface";

export const VersionSurface: React.FC<SurfaceProps<"version">> = () => {
  const { gitStatus, history, profile, changeProfile, exportProfile, saveProjectToRepo, showToast } =
    useWorkspace();
  return (
    <SurfaceBody>
      <ProjectVersionPanel
        profile={profile}
        gitStatus={gitStatus}
        history={history}
        onChangeProfile={changeProfile}
        onExportConfig={(p) => void exportProfile(p)}
        onSaveToRepo={saveProjectToRepo}
        onShowToast={showToast}
      />
    </SurfaceBody>
  );
};
