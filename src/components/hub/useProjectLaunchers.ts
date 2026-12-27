import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import type { IdeInstallation } from "../../types/models";
import type { HubProject } from "./hubProject";

export interface ProjectLaunchers {
  /** IDEs worth offering: Rider and Visual Studio, or VS Code when neither is installed. */
  ides: IdeInstallation[];
  openFolder: () => Promise<void>;
  openEditor: () => Promise<void>;
  openIde: (ide: IdeInstallation) => Promise<void>;
  openGitBash: () => Promise<void>;
  compileCpp: () => Promise<void>;
}

function pickIdes(ides: IdeInstallation[]): IdeInstallation[] {
  const main = ["rider", "visualstudio"]
    .map((kind) => ides.find((ide) => ide.kind === kind))
    .filter((ide): ide is IdeInstallation => Boolean(ide));
  if (main.length > 0) return main;
  const fallback = ides.find((ide) => ide.kind === "vscode");
  return fallback ? [fallback] : [];
}

/** Opens a project in the tools installed on the PC. */
export function useProjectLaunchers(project: HubProject): ProjectLaunchers {
  const { ides, settings, compileProjectCpp, showToast, t } = useWorkspace();
  const { profile, engine } = project;
  const engineId = profile.engineIdOverride || engine?.id || null;

  const run = async (action: () => Promise<unknown>, startedMessage?: string) => {
    try {
      await action();
      if (startedMessage) showToast(startedMessage);
    } catch (e) {
      showToast(String(e));
    }
  };

  return {
    ides: pickIdes(ides),
    openFolder: () => run(() => api.openFolderInExplorer(project.projectDir)),
    openEditor: () =>
      settings.autoCompileCppOnEditorLaunch !== false
        ? compileProjectCpp(profile, engineId, { openAfterCompile: true, onlyIfNeeded: true })
        : run(
            () => api.openInUnrealEditor(profile.uprojectPath, engineId),
            t(
              `Abrindo ${project.displayName} no Unreal Editor…`,
              `Opening ${project.displayName} in Unreal Editor…`
            )
          ),
    openIde: (ide) =>
      run(
        () => api.openInIde(profile.uprojectPath, ide.id),
        t(`Abrindo ${project.displayName} no ${ide.name}…`, `Opening ${project.displayName} in ${ide.name}…`)
      ),
    openGitBash: () => run(() => api.openGitBash(project.gitRoot ?? project.projectDir)),
    compileCpp: () => compileProjectCpp(profile, engineId),
  };
}
