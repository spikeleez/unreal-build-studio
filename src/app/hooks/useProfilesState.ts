import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import { api } from "../../api/tauri";
import type { BuildProfile, ProfileSecretsStatus } from "../../types/models";
import { useLatestRef } from "../../hooks/useLatestRef";

const AUTOSAVE_DELAY_MS = 450;

export const EMPTY_PROFILE_SECRETS: ProfileSecretsStatus = {
  hasSteamUsername: false,
  steamUsernameMasked: "",
  hasSteamPassword: false,
  hasPakSignPassword: false,
};

export function upsertProfileList(list: BuildProfile[], saved: BuildProfile): BuildProfile[] {
  return list.some((p) => p.id === saved.id)
    ? list.map((p) => (p.id === saved.id ? saved : p))
    : [...list, saved];
}

export interface ProfilesState {
  profiles: BuildProfile[];
  /** Always the latest list, including upserts not yet rendered. */
  profilesRef: MutableRefObject<BuildProfile[]>;
  setProfiles: Dispatch<SetStateAction<BuildProfile[]>>;
  activeProfileId: string;
  setActiveProfileId: Dispatch<SetStateAction<string>>;
  activeProfile: BuildProfile | null;
  profileSecrets: ProfileSecretsStatus;
  setProfileSecrets: Dispatch<SetStateAction<ProfileSecretsStatus>>;
  dirtyDraft: boolean;
  setDirtyDraft: Dispatch<SetStateAction<boolean>>;
  changeProfile: (updated: BuildProfile) => void;
  replaceProfile: (saved: BuildProfile) => void;
  upsertProfile: (saved: BuildProfile) => void;
  removeProfile: (profileId: string) => void;
}

export function useProfilesState(onAutosaveError: (error: unknown) => void): ProfilesState {
  const [profiles, setProfiles] = useState<BuildProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>("");
  const [profileSecrets, setProfileSecrets] =
    useState<ProfileSecretsStatus>(EMPTY_PROFILE_SECRETS);
  const [dirtyDraft, setDirtyDraft] = useState(false);

  const profilesRef = useRef<BuildProfile[]>(profiles);
  profilesRef.current = profiles;
  const saveTimersRef = useRef<Map<string, number>>(new Map());
  const onAutosaveErrorRef = useLatestRef(onAutosaveError);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null,
    [profiles, activeProfileId]
  );

  const cancelPendingAutosave = useCallback((profileId: string) => {
    const timer = saveTimersRef.current.get(profileId);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      saveTimersRef.current.delete(profileId);
    }
  }, []);

  const replaceProfile = useCallback((saved: BuildProfile) => {
    profilesRef.current = profilesRef.current.map((p) => (p.id === saved.id ? saved : p));
    setProfiles((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
  }, []);

  const upsertProfile = useCallback((saved: BuildProfile) => {
    profilesRef.current = upsertProfileList(profilesRef.current, saved);
    setProfiles((prev) => upsertProfileList(prev, saved));
  }, []);

  // A pending autosave would recreate the file of a profile that was just deleted.
  const removeProfile = useCallback(
    (profileId: string) => {
      cancelPendingAutosave(profileId);
      profilesRef.current = profilesRef.current.filter((p) => p.id !== profileId);
      setProfiles((prev) => prev.filter((p) => p.id !== profileId));
    },
    [cancelPendingAutosave]
  );

  // One timer per profile, so editing another profile within the delay never drops a save.
  const changeProfile = useCallback(
    (updated: BuildProfile) => {
      replaceProfile(updated);
      setDirtyDraft(true);
      cancelPendingAutosave(updated.id);
      const timer = window.setTimeout(async () => {
        saveTimersRef.current.delete(updated.id);
        try {
          await api.saveProfile(updated);
          if (saveTimersRef.current.size === 0) setDirtyDraft(false);
        } catch (e) {
          onAutosaveErrorRef.current(e);
        }
      }, AUTOSAVE_DELAY_MS);
      saveTimersRef.current.set(updated.id, timer);
    },
    [cancelPendingAutosave, replaceProfile, onAutosaveErrorRef]
  );

  return {
    profiles,
    profilesRef,
    setProfiles,
    activeProfileId,
    setActiveProfileId,
    activeProfile,
    profileSecrets,
    setProfileSecrets,
    dirtyDraft,
    setDirtyDraft,
    changeProfile,
    replaceProfile,
    upsertProfile,
    removeProfile,
  };
}
