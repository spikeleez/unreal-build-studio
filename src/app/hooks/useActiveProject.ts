import { useCallback, type MutableRefObject } from "react";
import { api } from "../../api/tauri";
import type { BuildProfile, GlobalSettings } from "../../types/models";
import { EMPTY_PROFILE_SECRETS, type ProfilesState } from "./useProfilesState";
import type { EnvironmentStatusState } from "./useEnvironmentStatus";
import type { ProjectInspectionState } from "./useProjectInspection";

export interface ActiveProjectDeps {
  profilesState: ProfilesState;
  project: ProjectInspectionState;
  environment: EnvironmentStatusState;
  settingsRef: MutableRefObject<GlobalSettings | null>;
  persistSettings: (next: GlobalSettings) => Promise<void>;
}

export interface ActiveProjectActions {
  /** Makes a project the one surfaces edit, and loads its details. */
  selectProfile: (id: string) => void;
  /** Adds or updates the project in the list and selects it. */
  activateProfile: (profile: BuildProfile, loadCommits?: boolean) => Promise<void>;
  /** Saves right away, for any project and not only the active one. */
  saveSpecificProfile: (updated: BuildProfile) => Promise<BuildProfile>;
}

export function useActiveProject({
  profilesState,
  project,
  environment,
  settingsRef,
  persistSettings,
}: ActiveProjectDeps): ActiveProjectActions {
  const {
    profilesRef,
    activeProfileId,
    setActiveProfileId,
    setProfileSecrets,
    replaceProfile,
    upsertProfile,
    setDirtyDraft,
  } = profilesState;
  const { refreshProjectAndGit } = project;
  const { refreshDiskAndSdk } = environment;

  const loadProjectDetails = useCallback(
    (profile: BuildProfile, loadCommits: boolean) => {
      const current = settingsRef.current;
      setActiveProfileId(profile.id);
      if (current && current.activeProfileId !== profile.id) {
        void persistSettings({ ...current, activeProfileId: profile.id });
      }
      api
        .getProfileSecretsStatus(profile.id)
        .then(setProfileSecrets)
        .catch(() => setProfileSecrets(EMPTY_PROFILE_SECRETS));
      void refreshProjectAndGit(profile, loadCommits);
      void refreshDiskAndSdk(profile, current);
    },
    [
      persistSettings,
      refreshDiskAndSdk,
      refreshProjectAndGit,
      setActiveProfileId,
      setProfileSecrets,
      settingsRef,
    ]
  );

  const selectProfile = useCallback(
    (id: string) => {
      const target = profilesRef.current.find((p) => p.id === id);
      if (target) loadProjectDetails(target, false);
    },
    [loadProjectDetails, profilesRef]
  );

  const activateProfile = useCallback(
    async (profile: BuildProfile, loadCommits = true) => {
      upsertProfile(profile);
      loadProjectDetails(profile, loadCommits);
    },
    [loadProjectDetails, upsertProfile]
  );

  const saveSpecificProfile = useCallback(
    async (updated: BuildProfile): Promise<BuildProfile> => {
      const saved = await api.saveProfile(updated);
      replaceProfile(saved);
      if (saved.id === activeProfileId) setDirtyDraft(false);
      return saved;
    },
    [activeProfileId, replaceProfile, setDirtyDraft]
  );

  return { selectProfile, activateProfile, saveSpecificProfile };
}
