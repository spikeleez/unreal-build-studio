import { useCallback, useState } from "react";
import { api } from "../../api/tauri";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import type { BuildProfile, CppCompileProgressEvent } from "../../types/models";
import type { Translate } from "../types";

const SUCCESS_VISIBLE_MS = 5000;

export type CppCompileMap = Record<string, CppCompileProgressEvent>;

export interface CppCompileState {
  cppCompileByProfile: CppCompileMap;
  compileProjectCpp: (
    profile: BuildProfile,
    engineId: string | null,
    options?: { openAfterCompile?: boolean; onlyIfNeeded?: boolean }
  ) => Promise<void>;
  dismissCppCompile: (profileId: string) => void;
}

function withoutProfile(map: CppCompileMap, profileId: string): CppCompileMap {
  if (!(profileId in map)) return map;
  const next = { ...map };
  delete next[profileId];
  return next;
}

/** Editor C++ builds, which run beside the pipeline and report to the card of the project. */
export function useCppCompile(showToast: (message: string) => void, t: Translate): CppCompileState {
  const [cppCompileByProfile, setCppCompileByProfile] = useState<CppCompileMap>({});

  const compileProjectCpp = useCallback<CppCompileState["compileProjectCpp"]>(
    async (profile, engineId, { openAfterCompile = false, onlyIfNeeded = false } = {}) => {
      try {
        const compiling = await api.compileProjectCpp(
          profile.id,
          profile.uprojectPath,
          engineId,
          openAfterCompile,
          onlyIfNeeded
        );
        if (!compiling && openAfterCompile) {
          showToast(
            t(`Abrindo ${profile.name} no Unreal Editor…`, `Opening ${profile.name} in Unreal Editor…`)
          );
        }
      } catch (e) {
        showToast(String(e));
      }
    },
    [showToast, t]
  );

  const dismissCppCompile = useCallback((profileId: string) => {
    setCppCompileByProfile((prev) => withoutProfile(prev, profileId));
  }, []);

  useTauriEvent<CppCompileProgressEvent>("cpp-compile-progress", (event) => {
    setCppCompileByProfile((prev) => ({ ...prev, [event.profileId]: event }));
    if (event.done && event.ok) {
      window.setTimeout(() => {
        setCppCompileByProfile((prev) => {
          const current = prev[event.profileId];
          return current?.done && current.ok ? withoutProfile(prev, event.profileId) : prev;
        });
      }, SUCCESS_VISIBLE_MS);
    }
  });

  return { cppCompileByProfile, compileProjectCpp, dismissCppCompile };
}
