import { useEffect, useState } from "react";
import { runsApi } from "../../api/runs";
import { useWorkspace } from "../../app/AppControllerContext";
import type { PackagedBuild } from "../../types/models";

/** Builds of a project ready to be sent, newest first. Null until the first read finishes. */
export function usePackagedBuilds(profileId: string, enabled: boolean): PackagedBuild[] | null {
  const { history } = useWorkspace();
  const [packages, setPackages] = useState<PackagedBuild[] | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    runsApi
      .listPackages(profileId)
      .then((found) => alive && setPackages(found))
      .catch(() => alive && setPackages([]));
    return () => {
      alive = false;
    };
  }, [enabled, history, profileId]);

  return packages;
}

export interface CloudPackages {
  packages: PackagedBuild[];
  loading: boolean;
  error: string | null;
}

/** Builds teammates left in the cloud. Read only while the list is open. */
export function useCloudPackages(profileId: string, enabled: boolean): CloudPackages {
  const [state, setState] = useState<CloudPackages>({ packages: [], loading: enabled, error: null });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    runsApi
      .listCloudPackages(profileId)
      .then((packages) => alive && setState({ packages, loading: false, error: null }))
      .catch((e) => alive && setState({ packages: [], loading: false, error: String(e) }));
    return () => {
      alive = false;
    };
  }, [enabled, profileId]);

  return state;
}
