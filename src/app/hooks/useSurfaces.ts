import { useCallback, useState } from "react";
import type {
  OpenSurfaceOptions,
  SurfaceId,
  SurfaceRequest,
} from "../surfaces/surfaceTypes";

export interface SurfacesState {
  surface: SurfaceRequest | null;
  showSurface: <K extends SurfaceId>(
    id: K,
    options?: Omit<OpenSurfaceOptions<K>, "profileId">
  ) => void;
  closeSurface: () => void;
}

/** Holds the single open surface. Opening another one replaces it instead of stacking. */
export function useSurfaces(): SurfacesState {
  const [surface, setSurface] = useState<SurfaceRequest | null>(null);

  const showSurface = useCallback(
    <K extends SurfaceId>(id: K, options: Omit<OpenSurfaceOptions<K>, "profileId"> = {}) => {
      const { params, returnTo } = options;
      setSurface((current) => {
        const origin: SurfaceRequest | null = !returnTo
          ? null
          : current?.id === returnTo
            ? current
            : ({ id: returnTo, params: {}, returnTo: null } as SurfaceRequest);
        return { id, params: params ?? {}, returnTo: origin } as SurfaceRequest;
      });
    },
    []
  );

  const closeSurface = useCallback(() => {
    setSurface((current) => current?.returnTo ?? null);
  }, []);

  return { surface, showSurface, closeSurface };
}
