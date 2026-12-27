import React, { useState } from "react";
import { Bell, Play } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useProjectName } from "../../app/hooks/useProjectName";
import { useI18n } from "../../i18n";
import type { NotificationMode, NotificationSoundPreset } from "../../types/models";
import { playNotificationSound } from "../../utils/sound";
import { ForgeButton, ForgeSelect } from "../ForgeUI";
import { SurfaceDisclosure, SurfaceRow, SurfaceToggleRow } from "../surface/ForgeSurface";
import type { SettingsSectionProps } from "./settingsSection";
import { useSettingsEditor } from "./useSettingsEditor";

const MODES: readonly { id: NotificationMode; pt: string; en: string }[] = [
  { id: "banner_and_sound", pt: "Aviso e som", en: "Alert and sound" },
  { id: "banner_only", pt: "Só aviso", en: "Alert only" },
  { id: "sound_only", pt: "Só som", en: "Sound only" },
  { id: "off", pt: "Desligado", en: "Off" },
];

const SOUNDS: readonly { id: NotificationSoundPreset; pt: string; en: string }[] = [
  { id: "chime", pt: "Cristal", en: "Crystal" },
  { id: "pulse", pt: "Pulso", en: "Pulse" },
  { id: "bell", pt: "Sino", en: "Bell" },
  { id: "synth", pt: "Sintetizador", en: "Synth" },
];

const DEFAULT_VOLUME = 75;

const VolumeSlider: React.FC<{ value: number; onCommit: (value: number) => void }> = ({
  value,
  onCommit,
}) => {
  const { t } = useI18n();
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? value;

  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    if (draft !== value) onCommit(draft);
  };

  return (
    <>
      <input
        type="range"
        aria-label={t("Volume", "Volume")}
        min={0}
        max={100}
        step={5}
        value={shown}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        className="w-[160px] accent-[var(--profile-accent)] cursor-pointer"
      />
      <span className="w-[36px] text-right text-[12px] leading-[16px] tabular-nums text-[var(--label-secondary)]">
        {shown}%
      </span>
    </>
  );
};

export const AlertsSection: React.FC<SettingsSectionProps> = ({ revealed }) => {
  const { t } = useI18n();
  const { profile, showToast, theme } = useWorkspace();
  const projectName = useProjectName();
  const { settings, patchSettings } = useSettingsEditor();

  const mode: NotificationMode =
    settings.notificationMode ?? (settings.notifyOnComplete === false ? "off" : "banner_and_sound");
  const preset = settings.notificationSoundPreset ?? "chime";
  const volume = settings.notificationVolume ?? DEFAULT_VOLUME;
  const hasSound = mode === "banner_and_sound" || mode === "sound_only";
  const hasBanner = mode === "banner_and_sound" || mode === "banner_only";
  const modeOption = MODES.find((option) => option.id === mode) ?? MODES[0];

  const test = async () => {
    if (hasSound) void playNotificationSound("success", preset, volume);
    if (!hasBanner) return;
    try {
      await api.showTrayNotification({
        kind: "success",
        title: t("Build concluída", "Build finished"),
        subtitle: projectName(profile.id, profile.name),
        body: t("Este é um aviso de teste.", "This is a test alert."),
        screenTarget: "settings",
        theme,
        language: settings.language ?? "pt-BR",
        accentColor: settings.appAccent ?? "mint",
      });
    } catch (e) {
      showToast(String(e));
    }
  };

  return (
    <SurfaceDisclosure
      id="settings_alerts"
      title={t("Som e avisos neste PC", "Sound and alerts on this PC")}
      summary={t(modeOption.pt, modeOption.en)}
      icon={<Bell className="w-[15px] h-[15px]" />}
      revealed={revealed}
      flush
    >
      <SurfaceRow label={t("Quando uma build terminar", "When a build finishes")}>
        <ForgeSelect
          aria-label={t("Quando uma build terminar", "When a build finishes")}
          value={mode}
          onChange={(e) => {
            const next = e.target.value as NotificationMode;
            void patchSettings({ notificationMode: next, notifyOnComplete: next !== "off" });
          }}
        >
          {MODES.map((option) => (
            <option key={option.id} value={option.id}>
              {t(option.pt, option.en)}
            </option>
          ))}
        </ForgeSelect>
        {mode !== "off" && (
          <ForgeButton size="sm" onClick={() => void test()}>
            <Play className="w-[12px] h-[12px]" />
            {t("Testar", "Test")}
          </ForgeButton>
        )}
      </SurfaceRow>
      {hasSound && (
        <SurfaceRow label={t("Som", "Sound")}>
          <ForgeSelect
            aria-label={t("Som", "Sound")}
            value={preset}
            onChange={(e) => {
              const next = e.target.value as NotificationSoundPreset;
              void patchSettings({ notificationSoundPreset: next });
              void playNotificationSound("success", next, volume);
            }}
          >
            {SOUNDS.map((option) => (
              <option key={option.id} value={option.id}>
                {t(option.pt, option.en)}
              </option>
            ))}
          </ForgeSelect>
        </SurfaceRow>
      )}
      {hasSound && (
        <SurfaceRow label={t("Volume", "Volume")}>
          <VolumeSlider
            value={volume}
            onCommit={(next) => {
              void patchSettings({ notificationVolume: next });
              void playNotificationSound("success", preset, next);
            }}
          />
        </SurfaceRow>
      )}
      {mode !== "off" && (
        <>
          <SurfaceToggleRow
            label={t("Avisar quando der certo", "Tell me about successes")}
            checked={settings.notifyOnSuccess ?? true}
            onChange={(v) => void patchSettings({ notifyOnSuccess: v })}
          />
          <SurfaceToggleRow
            label={t("Avisar quando falhar", "Tell me about failures")}
            checked={settings.notifyOnFailure ?? true}
            onChange={(v) => void patchSettings({ notifyOnFailure: v })}
          />
        </>
      )}
      {hasSound && (
        <>
          <SurfaceToggleRow
            label={t("Som curto ao fim de cada etapa", "Short sound after each stage")}
            checked={settings.notifyOnStageComplete ?? true}
            onChange={(v) => void patchSettings({ notifyOnStageComplete: v })}
          />
          <SurfaceToggleRow
            label={t("Tocar som com o app aberto na frente", "Play sounds while the app is in front")}
            checked={settings.notifySoundWhenFocused ?? true}
            onChange={(v) => void patchSettings({ notifySoundWhenFocused: v })}
          />
        </>
      )}
      {hasBanner && (
        <SurfaceToggleRow
          label={t("Mostrar aviso com o app aberto na frente", "Show alerts while the app is in front")}
          checked={settings.notifyBannerWhenFocused ?? false}
          onChange={(v) => void patchSettings({ notifyBannerWhenFocused: v })}
        />
      )}
    </SurfaceDisclosure>
  );
};
