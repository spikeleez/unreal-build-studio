import React, { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useI18n } from "../../i18n";
import type { NotificationConfig, WebhookSecretStatus } from "../../types/models";
import { ForgeButton } from "../ForgeUI";
import {
  SurfaceBody,
  SurfaceRow,
  SurfaceRows,
  SurfaceSection,
  SurfaceToggleRow,
} from "../surface/ForgeSurface";
import { createWebhookTarget, WEBHOOK_PROVIDERS, type WebhookProviderMeta } from "./webhookProviders";
import { WebhookTargetSection } from "./WebhookTargetSection";

const EMPTY_CONFIG: NotificationConfig = { enabledInPipeline: false, targets: [] };

export const NotificationsSurface: React.FC<SurfaceProps<"notifications">> = () => {
  const { t } = useI18n();
  const { changeProfile, openSurface, profile } = useWorkspace();
  const [secrets, setSecrets] = useState<Record<string, WebhookSecretStatus>>({});

  const config = profile.notificationConfig ?? EMPTY_CONFIG;
  const { targets } = config;
  const targetIds = targets.map((target) => target.id).join("|");

  useEffect(() => {
    if (!targetIds) return;
    let cancelled = false;
    api
      .getWebhookSecretsStatus(profile.id, targetIds.split("|"))
      .then((list) => {
        if (!cancelled) setSecrets(Object.fromEntries(list.map((item) => [item.targetId, item])));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [profile.id, targetIds]);

  const patch = (partial: Partial<NotificationConfig>) =>
    changeProfile({ ...profile, notificationConfig: { ...config, ...partial } });

  const addTarget = (meta: WebhookProviderMeta) =>
    patch({
      enabledInPipeline: targets.length === 0 || config.enabledInPipeline,
      targets: [...targets, createWebhookTarget(meta)],
    });

  return (
    <SurfaceBody>
      <SurfaceSection
        title={t("Avisar o time em", "Tell the team on")}
        action={WEBHOOK_PROVIDERS.map((meta) => (
          <ForgeButton key={meta.id} size="sm" onClick={() => addTarget(meta)}>
            <Plus className="w-[13px] h-[13px]" />
            {meta.label}
          </ForgeButton>
        ))}
      >
        {targets.length === 0 ? (
          <div className="rounded-[13px] border border-dashed border-[var(--border-control)] px-[16px] py-[26px] text-center text-[12.5px] leading-[17px] text-[var(--label-secondary)]">
            {t("Nenhum canal ainda.", "No channel yet.")}
          </div>
        ) : (
          <div className="flex flex-col gap-[8px]">
            <SurfaceRows>
              <SurfaceToggleRow
                label={t("Enviar avisos deste projeto", "Send notifications of this project")}
                checked={config.enabledInPipeline}
                onChange={(v) => patch({ enabledInPipeline: v })}
              />
            </SurfaceRows>
            {targets.map((target) => (
              <WebhookTargetSection
                key={target.id}
                profile={profile}
                target={target}
                secret={secrets[target.id]}
                onChange={(next) =>
                  patch({ targets: targets.map((item) => (item.id === next.id ? next : item)) })
                }
                onSecretChange={(next) =>
                  setSecrets((prev) => ({ ...prev, [next.targetId]: next }))
                }
                onRemove={() => patch({ targets: targets.filter((item) => item.id !== target.id) })}
              />
            ))}
          </div>
        )}
      </SurfaceSection>
      <SurfaceRows>
        <SurfaceRow
          label={t("Som e aviso neste PC", "Sound and alert on this PC")}
          hint={t("Vale para todos os projetos.", "Applies to every project.")}
        >
          <ForgeButton
            size="sm"
            onClick={() =>
              openSurface("settings", {
                params: { section: "alerts" },
                returnTo: "notifications",
              })
            }
          >
            {t("Ajustar", "Adjust")}
          </ForgeButton>
        </SurfaceRow>
      </SurfaceRows>
    </SurfaceBody>
  );
};
