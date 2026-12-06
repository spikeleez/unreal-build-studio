import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { automationApi } from "../api/automation";
import type { BuildSchedule } from "../types/automation";

export interface BuildSchedulesController {
  schedules: BuildSchedule[];
  error: string | null;
  save: (schedule: BuildSchedule) => Promise<void>;
  remove: (id: string) => Promise<void>;
  setEnabled: (id: string, enabled: boolean) => Promise<void>;
  runNow: (id: string) => Promise<number>;
}

export function useBuildSchedules(): BuildSchedulesController {
  const [schedules, setSchedules] = useState<BuildSchedule[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | null = null;

    automationApi
      .listBuildSchedules()
      .then((list) => alive && setSchedules(list))
      .catch((e) => alive && setError(String(e)));

    listen<BuildSchedule[]>("build-schedules-changed", (ev) => setSchedules(ev.payload)).then(
      (u) => {
        if (alive) unlisten = u;
        else u();
      }
    );

    return () => {
      alive = false;
      unlisten?.();
    };
  }, []);

  const apply = useCallback(async (action: () => Promise<BuildSchedule[]>) => {
    try {
      setSchedules(await action());
      setError(null);
    } catch (e) {
      setError(String(e));
      throw e;
    }
  }, []);

  return {
    schedules,
    error,
    save: useCallback((schedule) => apply(() => automationApi.saveBuildSchedule(schedule)), [apply]),
    remove: useCallback((id) => apply(() => automationApi.deleteBuildSchedule(id)), [apply]),
    setEnabled: useCallback(
      (id, enabled) => apply(() => automationApi.setBuildScheduleEnabled(id, enabled)),
      [apply]
    ),
    runNow: useCallback(async (id) => {
      try {
        const added = await automationApi.runBuildScheduleNow(id);
        setError(null);
        return added;
      } catch (e) {
        setError(String(e));
        throw e;
      }
    }, []),
  };
}
