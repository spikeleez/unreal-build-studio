import { useCallback, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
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

export interface ProfilesState {
  profiles: BuildProfile[];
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
}

export function useProfilesState(onAutosaveError: (error: unknown) => void): ProfilesState {
  const [profiles, setProfiles] = useState<BuildProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>("");
  const [profileSecrets, setProfileSecrets] =
    useState<ProfileSecretsStatus>(EMPTY_PROFILE_SECRETS);
  const [dirtyDraft, setDirtyDraft] = useState(false);

  const saveTimerRef = useRef<number | null>(null);
  const onAutosaveErrorRef = useLatestRef(onAutosaveError);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null,
    [profiles, activeProfileId]
  );

  const replaceProfile = useCallback((saved: BuildProfile) => {
    setProfiles((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
  }, []);

  const changeProfile = useCallback(
    (updated: BuildProfile) => {
      replaceProfile(updated);
      setDirtyDraft(true);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(async () => {
        try {
          await api.saveProfile(updated);
          setDirtyDraft(false);
        } catch (e) {
          onAutosaveErrorRef.current(e);
        }
      }, AUTOSAVE_DELAY_MS);
    },
    [replaceProfile, onAutosaveErrorRef]
  );

  return {
    profiles,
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
  };
}
