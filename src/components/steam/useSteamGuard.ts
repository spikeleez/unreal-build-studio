import { useCallback } from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { SteamGuardPromptEvent } from "../../types/models";

export interface SteamGuardRequest {
  prompt: SteamGuardPromptEvent;
  submitCode: (code: string) => Promise<void>;
}

/** Steam Guard request of the running project, or null while Steam asks for nothing. */
export function useSteamGuard(isProjectRunning: boolean): SteamGuardRequest | null {
  const { t } = useI18n();
  const { steamGuardPrompt, showToast } = useWorkspace();

  const submitCode = useCallback(
    async (code: string) => {
      try {
        await api.sendSteamGuardInput(code);
      } catch (e) {
        showToast(
          t(`Não foi possível enviar o código: ${String(e)}`, `Could not send the code: ${String(e)}`)
        );
        throw e;
      }
    },
    [showToast, t]
  );

  return isProjectRunning && steamGuardPrompt ? { prompt: steamGuardPrompt, submitCode } : null;
}
