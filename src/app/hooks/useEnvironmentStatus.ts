import { useCallback, useState } from "react";
import { api, type RescanResult } from "../../api/tauri";
import type {
  BuildProfile,
  DiskVolumeInfo,
  EngineInstallation,
  GlobalSettings,
  IdeInstallation,
  SteamSdkInfo,
} from "../../types/models";

export interface EnvironmentStatusState {
  engines: EngineInstallation[];
  ides: IdeInstallation[];
  diskInfo: DiskVolumeInfo | null;
  sdkInfo: SteamSdkInfo | null;
  rescanning: boolean;
  discoverEnvironment: (isAlive?: () => boolean) => Promise<void>;
  rescanEnvironment: () => Promise<RescanResult>;
  refreshDiskAndSdk: (
    profile: BuildProfile | null,
    currentSettings: GlobalSettings | null
  ) => Promise<void>;
  inspectSteamSdk: (sdkPath: string) => void;
}

export function useEnvironmentStatus(): EnvironmentStatusState {
  const [engines, setEngines] = useState<EngineInstallation[]>([]);
  const [ides, setIdes] = useState<IdeInstallation[]>([]);
  const [diskInfo, setDiskInfo] = useState<DiskVolumeInfo | null>(null);
  const [sdkInfo, setSdkInfo] = useState<SteamSdkInfo | null>(null);
  const [rescanning, setRescanning] = useState(false);

  const discoverEnvironment = useCallback(async (isAlive: () => boolean = () => true) => {
    await Promise.allSettled([
      api.discoverEngines().then((e) => isAlive() && setEngines(e)),
      api.discoverIdes().then((i) => isAlive() && setIdes(i)),
    ]);
  }, []);

  const rescanEnvironment = useCallback(async () => {
    setRescanning(true);
    try {
      const res = await api.rescanEnvironment();
      setEngines(res.engines);
      setIdes(res.ides);
      return res;
    } finally {
      setRescanning(false);
    }
  }, []);

  const inspectSteamSdk = useCallback((sdkPath: string) => {
    api
      .inspectSteamSdk(sdkPath)
      .then(setSdkInfo)
      .catch(() => {});
  }, []);

  const refreshDiskAndSdk = useCallback(
    async (profile: BuildProfile | null, currentSettings: GlobalSettings | null) => {
      if (!profile) return;
      const root =
        profile.outputConfig.outputRootDir.trim() ||
        currentSettings?.defaultBuildsRoot ||
        "";
      api
        .getDiskVolumeInfo(root)
        .then(setDiskInfo)
        .catch(() => {});

      const sdkPath =
        profile.steamConfig.steamSdkPathOverride.trim() ||
        currentSettings?.defaultSteamSdkPath ||
        "";
      if (sdkPath) {
        inspectSteamSdk(sdkPath);
      } else {
        setSdkInfo(null);
      }
    },
    [inspectSteamSdk]
  );

  return {
    engines,
    ides,
    diskInfo,
    sdkInfo,
    rescanning,
    discoverEnvironment,
    rescanEnvironment,
    refreshDiskAndSdk,
    inspectSteamSdk,
  };
}
