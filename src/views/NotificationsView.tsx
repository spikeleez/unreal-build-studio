import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, Play, Settings2, Volume2 } from "lucide-react";
import { useI18n } from "../i18n";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import type {
  BuildProfile,
  GlobalSettings,
  NotificationConfig,
  NotificationMode,
  WebhookProvider,
  WebhookSecretStatus,
  WebhookTarget,
} from "../types/models";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeFieldLabel,
  ForgeFooterBar,
  ForgePageHeader,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeSwitch,
  type ScreenId,
} from "../components/ForgeUI";
import {
  getWebhookProviderMeta,
  WEBHOOK_PROVIDERS,
  WebhookTargetCard,
} from "../components/WebhookTargetCard";
import { api } from "../api/tauri";
import { playNotificationSound } from "../utils/sound";

const EMPTY_NOTIFICATION_CONFIG: NotificationConfig = {
  enabledInPipeline: false,
  targets: [],
};

function createWebhookTarget(provider: WebhookProvider, label: string): WebhookTarget {
  return {
    id: `webhook-${Date.now()}`,
    label,
    provider,
    enabled: true,
    notifyOnStart: false,
    notifyOnSuccess: true,
    notifyOnFailure: true,
    notifyOnCancel: false,
    mention: "",
  };
}

export const NotificationsView: React.FC<{
  profile: BuildProfile;
  profiles: BuildProfile[];
  settings: GlobalSettings;
  isRunning: boolean;
  onSelectProfile: (id: string) => void;
  onChangeProfile: (p: BuildProfile) => void;
  onSaveSettings: (next: GlobalSettings) => void;
  onOpenNotificationSettings: () => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  profile,
  profiles,
  settings,
  isRunning,
  onSelectProfile,
  onChangeProfile,
  onSaveSettings,
  onOpenNotificationSettings,
  onNavigate,
}) => {
  const { t } = useI18n();
  const nc = profile.notificationConfig ?? EMPTY_NOTIFICATION_CONFIG;
  const [secrets, setSecrets] = useState<Record<string, WebhookSecretStatus>>({});

  const targetIdsKey = useMemo(() => nc.targets.map((tg) => tg.id).join("|"), [nc.targets]);

  const refreshSecrets = useCallback(async () => {
    const ids = targetIdsKey ? targetIdsKey.split("|") : [];
    if (ids.length === 0) {
      setSecrets({});
      return;
    }
    try {
      const list = await api.getWebhookSecretsStatus(profile.id, ids);
      setSecrets(Object.fromEntries(list.map((s) => [s.targetId, s])));
    } catch {
      setSecrets({});
    }
  }, [profile.id, targetIdsKey]);

  useEffect(() => {
    void refreshSecrets();
  }, [refreshSecrets]);

  const patchNc = (partial: Partial<NotificationConfig>) => {
    onChangeProfile({
      ...profile,
      notificationConfig: { ...nc, ...partial },
    });
  };

  const updateTarget = (next: WebhookTarget) => {
    patchNc({ targets: nc.targets.map((tg) => (tg.id === next.id ? next : tg)) });
  };

  const addTarget = (provider: WebhookProvider) => {
    const meta = getWebhookProviderMeta(provider);
    const label = t(meta.label.pt, meta.label.en);
    patchNc({
      enabledInPipeline: nc.targets.length === 0 ? true : nc.enabledInPipeline,
      targets: [...nc.targets, createWebhookTarget(provider, label)],
    });
  };

  const removeTarget = (id: string) => {
    patchNc({ targets: nc.targets.filter((tg) => tg.id !== id) });
  };

  const configuredCount = nc.targets.filter((tg) => tg.enabled && secrets[tg.id]?.hasUrl).length;
  const notificationMode = settings.notificationMode ?? "banner_and_sound";
  const soundPreset = settings.notificationSoundPreset ?? "chime";
  const soundVolume = settings.notificationVolume ?? 75;

  const handleTestDesktopAlert = async () => {
    if (notificationMode === "banner_and_sound" || notificationMode === "sound_only") {
      void playNotificationSound("success", soundPreset, soundVolume);
    }
    if (notificationMode === "banner_and_sound" || notificationMode === "banner_only") {
      try {
        await api.showTrayNotification({
          kind: "success",
          title: t("Teste de alerta", "Alert test"),
          subtitle: profile.name,
          body: t(
            "Os banners e efeitos sonoros do Build Studio estão ativos.",
            "Build Studio banners and sound effects are ready."
          ),
          screenTarget: "notifications",
          theme: settings.theme ?? "dark",
          language: settings.language ?? "pt-BR",
          accentColor: settings.appAccent ?? "mint",
        });
      } catch {
        // ignore outside Tauri
      }
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t("ESTÚDIO   /   NOTIFICAÇÕES", "STUDIO   /   NOTIFICATIONS")}
        rightMeta={`${profiles.length} ${
          profiles.length === 1
            ? t("projeto no Hub", "project in Hub")
            : t("projetos no Hub", "projects in Hub")
        }`}
        title={t("Alertas do sistema & webhooks.", "System alerts & webhooks.")}
        subtitle={t(
          "Configure alertas sonoros globais no Windows e personalize canais do Discord, Slack ou endpoints HTTP por projeto.",
          "Configure global Windows audio/banner alerts and per-project Discord, Slack or JSON webhook destinations."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        {/* Global Desktop Alert & Sound Quick Control */}
        <ForgeCard highlighted className="flex flex-col gap-[14px]">
          <div className="flex items-start justify-between gap-[16px] flex-wrap">
            <div className="flex items-start gap-[10px]">
              <div className="w-[34px] h-[34px] rounded-[10px] bg-[var(--fill-primary)] border border-[var(--divider)] flex items-center justify-center shrink-0">
                <Bell className="w-[16px] h-[16px] text-[var(--profile-ink)]" />
              </div>
              <div className="flex flex-col gap-[2px]">
                <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                  {t("Alertas globais no computador", "Global desktop alerts")}
                </h2>
                <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] m-0">
                  {t(
                    "Vale para todas as builds do Hub e automações em segundo plano.",
                    "Applies to all Hub builds and scheduled automations."
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-[8px] flex-wrap">
              <ForgeButton size="sm" onClick={() => void handleTestDesktopAlert()}>
                <Play className="w-[13px] h-[13px]" />
                {t("Testar som e banner", "Test sound & banner")}
              </ForgeButton>
              <ForgeButton size="sm" onClick={onOpenNotificationSettings}>
                <Settings2 className="w-[13px] h-[13px]" />
                {t("Ajustes de timbre", "Sound settings")}
              </ForgeButton>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-[12px] pt-[4px] border-t border-[var(--divider)]">
            <ForgeFieldLabel label={t("Modo de notificação", "Notification mode")}>
              <ForgeSelect
                value={notificationMode}
                onChange={(e) =>
                  onSaveSettings({
                    ...settings,
                    notificationMode: e.target.value as NotificationMode,
                  })
                }
              >
                <option value="banner_and_sound">
                  {t("Banner flutuante + Som", "Floating banner + Sound")}
                </option>
                <option value="banner_only">{t("Somente banner", "Banner only")}</option>
                <option value="sound_only">{t("Somente som", "Sound only")}</option>
                <option value="off">{t("Silencioso (Desativado)", "Silent (Off)")}</option>
              </ForgeSelect>
            </ForgeFieldLabel>

            <div className="flex flex-col gap-[6px]">
              <span className="text-[11.5px] leading-[15px] font-medium text-[var(--label-secondary)]">
                {t("Perfil sonoro ativo", "Active sound preset")}
              </span>
              <div className="h-[40px] rounded-[12px] border border-[var(--border-control)] bg-[var(--fill-primary)] px-[14px] flex items-center justify-between gap-[10px]">
                <span className="flex items-center gap-[8px] text-[12.5px] text-[var(--label-primary)]">
                  <Volume2 className="w-[14px] h-[14px] text-[var(--profile-ink)]" />
                  <span className="capitalize">{soundPreset}</span>
                </span>
                <ForgeStatusBadge tone="neutral">{soundVolume}%</ForgeStatusBadge>
              </div>
            </div>
          </div>
        </ForgeCard>

        {/* Per-project Webhooks Section */}
        <ForgeCard className="flex flex-col gap-[14px]">
          <div className="flex items-center justify-between gap-[16px] flex-wrap">
            <div className="flex flex-col gap-[4px]">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                {t("Webhooks por projeto", "Per-project webhooks")}
              </h2>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] m-0">
                {t(
                  `${configuredCount} de ${nc.targets.length} destinos ativos para "${profile.name}".`,
                  `${configuredCount} of ${nc.targets.length} active destinations for "${profile.name}".`
                )}
              </p>
            </div>
            <div className="flex items-center gap-[12px] flex-wrap">
              {profiles.length > 1 && (
                <div className="min-w-[200px]">
                  <ForgeSelect
                    value={profile.id}
                    disabled={isRunning}
                    onChange={(e) => onSelectProfile(e.target.value)}
                  >
                    {profiles.map((proj) => (
                      <option key={proj.id} value={proj.id}>
                        {proj.name}
                      </option>
                    ))}
                  </ForgeSelect>
                </div>
              )}
              <ForgeSwitch
                checked={nc.enabledInPipeline}
                onChange={(v) => patchNc({ enabledInPipeline: v })}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-[10px]">
            {WEBHOOK_PROVIDERS.map((p) => (
              <ForgeButton key={p.id} size="sm" onClick={() => addTarget(p.id)}>
                {`+ ${t(p.label.pt, p.label.en)}`}
              </ForgeButton>
            ))}
          </div>
        </ForgeCard>

        {nc.targets.length === 0 && (
          <ForgeCallout tone="accent">
            {t(
              `Nenhum destino configurado para "${profile.name}". Adicione um webhook do Discord, Slack ou um endpoint JSON próprio para avisar o time automaticamente.`,
              `No destinations yet for "${profile.name}". Add a Discord, Slack, or custom JSON webhook to notify your team automatically.`
            )}
          </ForgeCallout>
        )}

        {nc.targets.map((target) => (
          <WebhookTargetCard
            key={target.id}
            target={target}
            secretStatus={secrets[target.id]}
            disabled={isRunning}
            onChange={updateTarget}
            onRemove={() => removeTarget(target.id)}
            onSaveUrl={async (url) => {
              const st = await api.setWebhookUrl(profile.id, target.id, url);
              setSecrets((prev) => ({ ...prev, [target.id]: st }));
            }}
            onTest={() => api.testWebhook(profile, target.id)}
          />
        ))}

        {nc.targets.length > 0 && !nc.enabledInPipeline && (
          <ForgeCallout tone="yellow">
            {t(
              `Os webhooks estão pausados para "${profile.name}". Os destinos ficam salvos, mas nada é enviado durante as builds.`,
              `Webhooks are paused for "${profile.name}". Destinations are kept, but nothing is sent during builds.`
            )}
          </ForgeCallout>
        )}
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${t("NOTIFICAÇÕES & WEBHOOKS", "NOTIFICATIONS & WEBHOOKS")}     ·     ${profile.name}`}
      >
        <ForgeButton onClick={() => onNavigate("overview")}>
          {t("Voltar ao Hub", "Back to Hub")}
        </ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("history")}>
          {t("Ver histórico", "View history")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};
