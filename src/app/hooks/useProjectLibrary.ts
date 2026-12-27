import { useCallback } from "react";
import { api } from "../../api/tauri";
import type { BuildProfile, HubProjectQuickInfo, ProjectInspection } from "../../types/models";
import { isSamePath } from "../../utils/paths";
import type { Translate } from "../types";
import type { ActiveProjectActions } from "./useActiveProject";
import type { ProfilesState } from "./useProfilesState";
import type { ProjectInspectionState } from "./useProjectInspection";

export interface HubGameProfileRequest {
  uprojectPath: string;
  engineId: string;
  steamAppId: string;
  quickInfo: HubProjectQuickInfo | null;
  importedRawJson?: string | null;
}

export interface AddProjectOptions {
  activate?: boolean;
  announce?: boolean;
}

export interface ProjectLibraryDeps {
  profilesState: ProfilesState;
  project: ProjectInspectionState;
  activeProject: ActiveProjectActions;
  showToast: (message: string) => void;
  t: Translate;
}

export interface ProjectLibrary {
  createHubGameProfile: (
    request: HubGameProfileRequest,
    options?: AddProjectOptions
  ) => Promise<BuildProfile>;
  /** Removes projects from the Hub and returns how many were removed. */
  deleteProfiles: (targets: BuildProfile[]) => Promise<number>;
  resetProjectToRepo: (
    profile: BuildProfile,
    presetName?: string | null
  ) => Promise<BuildProfile | null>;
  saveProjectToRepo: (profile: BuildProfile) => Promise<void>;
  exportProfile: (profile: BuildProfile) => Promise<void>;
}

function pickGameTarget(
  inspection: ProjectInspection | null,
  quickInfo: HubProjectQuickInfo | null,
  fallback: string
): string {
  return (
    inspection?.targets.find((target) => target.targetType === "Game")?.name ||
    inspection?.targets[0]?.name ||
    quickInfo?.targets.find((target) => target.targetType === "Game")?.name ||
    fallback
  );
}

function exportFileName(profile: BuildProfile): string {
  const slug = profile.name.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  return `${slug || "projeto"}.build.json`;
}

/** Adds, removes, exports and resets the projects listed in the Hub. */
export function useProjectLibrary({
  profilesState,
  project,
  activeProject,
  showToast,
  t,
}: ProjectLibraryDeps): ProjectLibrary {
  const {
    profilesRef,
    activeProfileId,
    replaceProfile,
    upsertProfile,
    removeProfile,
    setDirtyDraft,
  } = profilesState;
  const { refreshProjectAndGit } = project;
  const { activateProfile, saveSpecificProfile, selectProfile } = activeProject;

  const createHubGameProfile = useCallback<ProjectLibrary["createHubGameProfile"]>(
    async (request, { activate = true, announce = true } = {}) => {
      // Callers may add several projects before React renders again, so the ref is the only fresh list.
      const known = profilesRef.current;
      const existing = known.find((p) => isSamePath(p.uprojectPath, request.uprojectPath));
      const inspection = await api.inspectProject(request.uprojectPath).catch(() => null);
      const derivedName =
        inspection?.displayName ||
        request.quickInfo?.displayName ||
        inspection?.projectName ||
        request.quickInfo?.projectName ||
        "Unreal Project";

      const reusableBlank = known.every((p) => !p.uprojectPath.trim()) ? known[0] ?? null : null;
      const base =
        existing ??
        (request.importedRawJson
          ? await api.importProfileJson(request.importedRawJson)
          : reusableBlank ?? (await api.createProfile(derivedName)));

      const identity: Pick<BuildProfile, "name" | "uprojectPath" | "engineIdOverride"> = {
        name: derivedName,
        uprojectPath: request.uprojectPath,
        engineIdOverride: request.engineId || null,
      };
      let next: BuildProfile = {
        ...base,
        ...identity,
        unrealConfig: {
          ...base.unrealConfig,
          targetName:
            base.unrealConfig.targetName ||
            pickGameTarget(inspection, request.quickInfo, base.unrealConfig.targetName),
        },
        gitConfig: {
          ...base.gitConfig,
          targetBranch: request.quickInfo?.gitBranch || base.gitConfig.targetBranch,
        },
        steamConfig: {
          ...base.steamConfig,
          appId: request.steamAppId || base.steamConfig.appId,
        },
      };

      let repoFile: string | null = null;
      // Adding a known project again must keep its local settings (templates, Steam, output).
      if (!existing && !request.importedRawJson) {
        const repo = await api.inspectProjectRepoConfig(next).catch(() => null);
        if (repo?.found && repo.config) {
          const fromRepo = await api.resetProjectToRepoConfig(next, null).catch(() => next);
          next = {
            ...fromRepo,
            ...identity,
            steamConfig: {
              ...fromRepo.steamConfig,
              appId: fromRepo.steamConfig.appId.trim() || request.steamAppId,
            },
          };
          repoFile = repo.fileName;
        }
      }

      const saved = await api.saveProfile(next);
      if (activate) await activateProfile(saved);
      else upsertProfile(saved);
      if (announce) {
        showToast(
          existing
            ? t(`${derivedName} já estava no Hub.`, `${derivedName} was already in the Hub.`)
            : repoFile
              ? t(
                  `${derivedName} adicionado com a configuração do repositório (${repoFile}).`,
                  `${derivedName} added with the repository configuration (${repoFile}).`
                )
              : t(`${derivedName} adicionado ao Hub.`, `${derivedName} added to the Hub.`)
        );
      }
      return saved;
    },
    [activateProfile, profilesRef, showToast, t, upsertProfile]
  );

  const deleteProfiles = useCallback<ProjectLibrary["deleteProfiles"]>(
    async (targets) => {
      if (targets.length === 0) return 0;
      const targetIds = new Set(targets.map((p) => p.id));
      const removedActive = targetIds.has(activeProfileId);
      // The app always needs one profile, so the last one is cleared instead of deleted.
      const cleared = profilesRef.current.every((p) => targetIds.has(p.id)) ? targets[0] : null;

      let removed = 0;
      for (const profile of targets) {
        if (profile.id === cleared?.id) {
          await saveSpecificProfile({
            ...profile,
            uprojectPath: "",
            engineIdOverride: null,
            name: t("Novo Projeto", "New Project"),
          });
          removed += 1;
          continue;
        }
        removeProfile(profile.id);
        try {
          await api.deleteProfile(profile.id);
          removed += 1;
        } catch (e) {
          upsertProfile(profile);
          showToast(
            t(
              `Erro removendo "${profile.name}": ${String(e)}`,
              `Error removing "${profile.name}": ${String(e)}`
            )
          );
        }
      }

      const fallback = profilesRef.current[0];
      if (removedActive && !cleared && fallback) selectProfile(fallback.id);
      return removed;
    },
    [
      activeProfileId,
      profilesRef,
      removeProfile,
      saveSpecificProfile,
      selectProfile,
      showToast,
      t,
      upsertProfile,
    ]
  );

  const resetProjectToRepo = useCallback<ProjectLibrary["resetProjectToRepo"]>(
    async (profile, presetName = null) => {
      try {
        const updated = await api.resetProjectToRepoConfig(profile, presetName);
        replaceProfile(updated);
        if (updated.id === activeProfileId) {
          setDirtyDraft(false);
          void refreshProjectAndGit(updated, true);
        }
        showToast(
          presetName
            ? t(
                `Configuração "${presetName}" do repositório aplicada.`,
                `Repository configuration "${presetName}" applied.`
              )
            : t("Configuração do repositório aplicada.", "Repository configuration applied.")
        );
        return updated;
      } catch (e) {
        showToast(String(e));
        return null;
      }
    },
    [activeProfileId, refreshProjectAndGit, replaceProfile, setDirtyDraft, showToast, t]
  );

  const saveProjectToRepo = useCallback<ProjectLibrary["saveProjectToRepo"]>(
    async (profile) => {
      try {
        const status = await api.saveProjectRepoConfig(profile, true);
        showToast(
          t(
            `Configuração salva no repositório (${status.fileName}).`,
            `Configuration saved to the repository (${status.fileName}).`
          )
        );
      } catch (e) {
        showToast(String(e));
      }
    },
    [showToast, t]
  );

  const exportProfile = useCallback<ProjectLibrary["exportProfile"]>(
    async (profile) => {
      try {
        const path = await api.pickSavePath(
          t("Exportar perfil", "Export profile"),
          exportFileName(profile),
          { name: "JSON", extensions: ["json"] }
        );
        if (!path) return;
        await api.writeTextFile(path, await api.exportProfileJson(profile.id));
        showToast(t(`Perfil exportado para ${path}`, `Profile exported to ${path}`));
      } catch (e) {
        showToast(t(`Erro exportando perfil: ${String(e)}`, `Error exporting profile: ${String(e)}`));
      }
    },
    [showToast, t]
  );

  return {
    createHubGameProfile,
    deleteProfiles,
    resetProjectToRepo,
    saveProjectToRepo,
    exportProfile,
  };
}
