export type SettingsSectionId =
  | "appearance"
  | "particles"
  | "general"
  | "alerts"
  | "accounts"
  | "environment"
  | "mcp"
  | "updates"
  | "data";

/** Parameters each surface accepts. A new surface starts with an entry here. */
export interface SurfaceParamsMap {
  activity: { profileId?: string; historyEntryId?: string };
  console: { historyEntryId?: string };
  destination: Record<string, never>;
  git: Record<string, never>;
  notifications: Record<string, never>;
  plugin: { pluginId?: string };
  release_notes: Record<string, never>;
  /** Without `scheduleId`, `create` skips the list of the project and starts a new one. */
  schedule: { scheduleId?: string; create?: boolean };
  sequence: { sequenceId?: string };
  settings: { section?: SettingsSectionId };
  steam: Record<string, never>;
  unreal: Record<string, never>;
  version: Record<string, never>;
}

export type SurfaceId = keyof SurfaceParamsMap;

export interface SurfaceRequestOf<K extends SurfaceId> {
  id: K;
  params: SurfaceParamsMap[K];
  returnTo: SurfaceRequest | null;
}

export type SurfaceRequest = { [K in SurfaceId]: SurfaceRequestOf<K> }[SurfaceId];

export interface OpenSurfaceOptions<K extends SurfaceId> {
  /** Project the surface edits. It becomes the active project before the surface opens. */
  profileId?: string;
  params?: SurfaceParamsMap[K];
  /** Surface shown again when this one closes. */
  returnTo?: SurfaceId;
}

export type OpenSurface = <K extends SurfaceId>(id: K, options?: OpenSurfaceOptions<K>) => void;

export interface SurfaceProps<K extends SurfaceId = SurfaceId> {
  params: SurfaceParamsMap[K];
}
