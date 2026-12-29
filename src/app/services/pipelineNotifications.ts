import { api } from "../../api/tauri";
import type {
  GlobalSettings,
  NotificationMode,
  PipelineActionMode,
  TrayNotificationPayload,
} from "../../types/models";
import { playNotificationSound, type SoundEventKind } from "../../utils/sound";
import type { Translate } from "../types";

export function resolveNotificationMode(settings: GlobalSettings | null): NotificationMode {
  return (
    settings?.notificationMode ??
    (settings?.notifyOnComplete === false ? "off" : "banner_and_sound")
  );
}

function allowsSound(mode: NotificationMode): boolean {
  return mode === "banner_and_sound" || mode === "sound_only";
}

function allowsBanner(mode: NotificationMode): boolean {
  return mode === "banner_and_sound" || mode === "banner_only";
}

function playSound(settings: GlobalSettings | null, kind: SoundEventKind): void {
  void playNotificationSound(
    kind,
    settings?.notificationSoundPreset ?? "chime",
    settings?.notificationVolume ?? 75
  );
}

export async function notifyStageCompleted(settings: GlobalSettings | null): Promise<void> {
  const mode = resolveNotificationMode(settings);
  if (mode === "off" || settings?.notifyOnStageComplete === false) return;
  if (!allowsSound(mode)) return;
  const activeNow = await api.isMainWindowActive().catch(() => true);
  if (!activeNow || (settings?.notifySoundWhenFocused ?? true)) {
    playSound(settings, "stage");
  }
}

export interface PipelineOutcomeNotification {
  sound: SoundEventKind;
  banner: TrayNotificationPayload;
}

async function deliverOutcome(
  settings: GlobalSettings | null,
  notification: PipelineOutcomeNotification
): Promise<void> {
  const mode = resolveNotificationMode(settings);
  const activeNow = await api.isMainWindowActive().catch(() => true);

  if (allowsSound(mode) && (!activeNow || (settings?.notifySoundWhenFocused ?? true))) {
    playSound(settings, notification.sound);
  }

  if (allowsBanner(mode) && (!activeNow || Boolean(settings?.notifyBannerWhenFocused))) {
    void api.showTrayNotification(notification.banner);
  }
}

export async function notifyPipelineSucceeded(
  settings: GlobalSettings | null,
  banner: TrayNotificationPayload
): Promise<void> {
  if (resolveNotificationMode(settings) === "off" || settings?.notifyOnSuccess === false) return;
  await deliverOutcome(settings, { sound: "success", banner });
}

export async function notifyPipelineFailed(
  settings: GlobalSettings | null,
  banner: TrayNotificationPayload
): Promise<void> {
  if (resolveNotificationMode(settings) === "off" || settings?.notifyOnFailure === false) return;
  await deliverOutcome(settings, { sound: "failed", banner });
}

export function describePipelineSuccess(
  mode: PipelineActionMode,
  steamBranch: string,
  t: Translate
): { title: string; body: string } {
  switch (mode) {
    case "git_only":
      return {
        title: t("Git sincronizado", "Git synced"),
        body: t(
          "Repositório atualizado com sucesso em segundo plano.",
          "Repository updated successfully in the background."
        ),
      };
    case "unreal_only":
      return {
        title: t("Build concluída", "Build completed"),
        body: t(
          "Build da Unreal Engine gerada e pronta localmente.",
          "Unreal Engine build packaged and ready locally."
        ),
      };
    case "steam_only":
      return {
        title: t("Envio à Steam concluído", "Steam upload completed"),
        body: steamBranch
          ? t(
              `Artefato enviado para a branch ${steamBranch} na Steam.`,
              `Artifact uploaded to Steam branch ${steamBranch}.`
            )
          : t(
              "Artefato enviado para a Steam, sem ativar nenhuma branch.",
              "Artifact uploaded to Steam without setting any branch live."
            ),
      };
    case "steam_login_test":
      return {
        title: t("Conta Steam conectada", "Steam account connected"),
        body: t(
          "Os próximos envios entram sem pedir o Steam Guard.",
          "The next uploads sign in without asking for Steam Guard."
        ),
      };
    case "plugin_package":
      return {
        title: t("Plugin empacotado", "Plugin packaged"),
        body: t("O pacote está pronto na pasta de destino.", "The package is ready in its folder."),
      };
    default:
      return {
        title: t("Pipeline concluída", "Pipeline completed"),
        body: steamBranch
          ? t(
              `Git sincronizado, build gerada e envio para ${steamBranch} concluído.`,
              `Git synced, build packaged, and uploaded to ${steamBranch}.`
            )
          : t("Todas as etapas foram concluídas.", "All steps completed."),
      };
  }
}
