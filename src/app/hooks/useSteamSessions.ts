import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api/tauri";
import { useLatestRef } from "../../hooks/useLatestRef";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import type {
  BuildProfile,
  PipelineActionMode,
  ProfileSecretsStatus,
  SteamSessionStatus,
} from "../../types/models";

export interface SteamAccountInput {
  /** Empty keeps the account the project already has. */
  username: string;
  password: string;
}

export interface ReusableSteamAccount {
  sourceProfileId: string;
  projectName: string;
  accountMasked: string;
}

export interface SteamSessionsDeps {
  profiles: BuildProfile[];
  defaultSdkPath: string;
  startPipeline: (
    mode: PipelineActionMode,
    overrideDir?: string | null,
    profileOverride?: BuildProfile
  ) => Promise<void>;
  onSecretsSaved: (profileId: string, status: ProfileSecretsStatus) => void;
}

export interface SteamSessionsState {
  /** Null until the first read finishes. */
  statusOf: (profileId: string) => SteamSessionStatus | null;
  /** Accounts connected in other projects that this one can use without signing in again. */
  reusableAccountsFor: (profileId: string) => ReusableSteamAccount[];
  /** Project that last tried to connect, so the error of that run shows only there. */
  lastAttemptProfileId: string | null;
  connect: (profile: BuildProfile, account?: SteamAccountInput) => Promise<void>;
  reuseAccount: (profileId: string, sourceProfileId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

export function useSteamSessions({
  profiles,
  defaultSdkPath,
  startPipeline,
  onSecretsSaved,
}: SteamSessionsDeps): SteamSessionsState {
  const [statuses, setStatuses] = useState<Record<string, SteamSessionStatus>>({});
  const [lastAttemptProfileId, setLastAttemptProfileId] = useState<string | null>(null);
  const requestRef = useRef(0);
  const startPipelineRef = useLatestRef(startPipeline);
  const onSecretsSavedRef = useLatestRef(onSecretsSaved);

  const refresh = useCallback(async () => {
    const request = ++requestRef.current;
    const next = await api.listSteamSessions().catch(() => null);
    if (next && request === requestRef.current) setStatuses(next);
  }, []);

  const profileIds = profiles.map((profile) => profile.id).join("|");
  useEffect(() => {
    if (profileIds) void refresh();
  }, [profileIds, defaultSdkPath, refresh]);

  useTauriEvent<void>("steam-session-changed", refresh);

  const connect = useCallback<SteamSessionsState["connect"]>(
    async (profile, account) => {
      if (account) {
        const username = account.username.trim();
        const saved = await api.updateProfileSecrets(profile.id, {
          steamUsername: username || null,
          steamPassword: account.password,
        });
        onSecretsSavedRef.current(profile.id, saved);
        await refresh();
      }
      setLastAttemptProfileId(profile.id);
      await startPipelineRef.current("steam_login_test", null, profile);
    },
    [onSecretsSavedRef, refresh, startPipelineRef]
  );

  const reuseAccount = useCallback<SteamSessionsState["reuseAccount"]>(
    async (profileId, sourceProfileId) => {
      await api.reuseSteamAccount(profileId, sourceProfileId);
      const saved = await api.getProfileSecretsStatus(profileId);
      onSecretsSavedRef.current(profileId, saved);
      await refresh();
    },
    [onSecretsSavedRef, refresh]
  );

  return useMemo(
    () => ({
      statusOf: (profileId) => statuses[profileId] ?? null,
      reusableAccountsFor: (profileId) => {
        const current = statuses[profileId]?.accountMasked;
        const byAccount = new Map<string, ReusableSteamAccount>();
        for (const { id, name } of profiles) {
          const status = statuses[id];
          if (id === profileId || status?.state !== "connected") continue;
          if (status.accountMasked === current || byAccount.has(status.accountMasked)) continue;
          byAccount.set(status.accountMasked, {
            sourceProfileId: id,
            projectName: name,
            accountMasked: status.accountMasked,
          });
        }
        return [...byAccount.values()];
      },
      lastAttemptProfileId,
      connect,
      reuseAccount,
      refresh,
    }),
    [statuses, profiles, lastAttemptProfileId, connect, reuseAccount, refresh]
  );
}
