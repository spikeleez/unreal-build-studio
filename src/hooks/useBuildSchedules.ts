import { useCallback, useEffect, useState } from "react";
import { automationApi } from "../api/automation";
import { useTauriEvent } from "./useTauriEvent";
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

  useTauriEvent<BuildSchedule[]>("build-schedules-changed", setSchedules);

  useEffect(() => {
    let alive = true;
    automationApi
      .listBuildSchedules()
      .then((list) => alive && setSchedules(list))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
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
