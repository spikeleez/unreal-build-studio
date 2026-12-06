import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useI18n } from "../i18n";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import type {
  BuildProfile,
  NotificationConfig,
  WebhookProvider,
  WebhookSecretStatus,
  WebhookTarget,
} from "../types/models";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeFooterBar,
  ForgePageHeader,
  ForgeSwitch,
  type ScreenId,
} from "../components/ForgeUI";
import {
  getWebhookProviderMeta,
  WEBHOOK_PROVIDERS,
  WebhookTargetCard,
} from "../components/WebhookTargetCard";
import { api } from "../api/tauri";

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
  isRunning: boolean;
  onChangeProfile: (p: BuildProfile) => void;
  onNavigate: (s: ScreenId) => void;
}> = ({ profile, isRunning, onChangeProfile, onNavigate }) => {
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

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t("WORKSPACE   /   NOTIFICAÇÕES", "WORKSPACE   /   NOTIFICATIONS")}
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
        title={t("Avise o time a cada build.", "Keep the team posted on every build.")}
        subtitle={t(
          "Envie início, sucesso e falha das builds para Discord, Slack ou qualquer endpoint JSON.",
          "Send build start, success and failure to Discord, Slack or any JSON endpoint."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        <ForgeCard className="flex flex-col gap-[12px]">
          <div className="flex items-center justify-between gap-[16px]">
            <div className="flex flex-col gap-[4px]">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("Notificações por webhook", "Webhook notifications")}
              </h2>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] m-0">
                {t(
                  `${configuredCount} de ${nc.targets.length} destinos prontos para receber avisos.`,
                  `${configuredCount} of ${nc.targets.length} destinations ready to receive updates.`
                )}
              </p>
            </div>
            <ForgeSwitch
              checked={nc.enabledInPipeline}
              onChange={(v) => patchNc({ enabledInPipeline: v })}
            />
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
              "Nenhum destino ainda. Adicione um webhook do Discord, Slack ou um endpoint JSON próprio para receber versão, número da build e Steam BuildID automaticamente.",
              "No destinations yet. Add a Discord or Slack webhook, or your own JSON endpoint, to receive version, build number and Steam BuildID automatically."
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
              "As notificações estão desativadas para este perfil. Os destinos ficam salvos, mas nada é enviado durante as builds.",
              "Notifications are disabled for this profile. Destinations are kept, but nothing is sent during builds."
            )}
          </ForgeCallout>
        )}
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={() => onNavigate("steam")}>{t("Voltar", "Back")}</ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("history")}>
          {t("Ver histórico", "View history")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};
