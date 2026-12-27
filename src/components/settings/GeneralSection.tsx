import React from "react";
import { SlidersHorizontal } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { AppLanguage, CloseBehavior } from "../../types/models";
import { DraftTextField } from "../DraftTextField";
import { ForgeSegmentedControl, type ForgeSegmentedOption } from "../ForgeSegmentedControl";
import { ForgeSelect } from "../ForgeUI";
import { SurfaceDisclosure, SurfaceRow, SurfaceToggleRow } from "../surface/ForgeSurface";
import type { SettingsSectionProps } from "./settingsSection";
import { useSettingsEditor } from "./useSettingsEditor";

const LANGUAGES: readonly ForgeSegmentedOption<AppLanguage>[] = [
  { id: "pt-BR", label: "Português" },
  { id: "en", label: "English" },
];

const MIN_HISTORY_ENTRIES = 20;
const MAX_HISTORY_ENTRIES = 2000;

export const GeneralSection: React.FC<SettingsSectionProps> = ({ revealed }) => {
  const { t, lang } = useI18n();
  const { buildQueue } = useWorkspace();
  const { settings, patchSettings } = useSettingsEditor();

  const saveHistoryLimit = (raw: string) => {
    const typed = Number(raw);
    if (!Number.isFinite(typed) || typed <= 0) return;
    void patchSettings({
      maxHistoryEntries: Math.min(
        MAX_HISTORY_ENTRIES,
        Math.max(MIN_HISTORY_ENTRIES, Math.round(typed))
      ),
    });
  };

  return (
    <SurfaceDisclosure
      id="settings_general"
      title={t("Geral", "General")}
      summary={LANGUAGES.find((option) => option.id === lang)?.label as string}
      icon={<SlidersHorizontal className="w-[15px] h-[15px]" />}
      revealed={revealed}
      flush
    >
      <SurfaceRow label={t("Idioma", "Language")}>
        <ForgeSegmentedControl
          layoutId="settings-language"
          label={t("Idioma", "Language")}
          options={LANGUAGES}
          value={lang}
          onChange={(language) => void patchSettings({ language })}
          className="w-[220px]"
        />
      </SurfaceRow>
      <SurfaceRow label={t("Ao fechar a janela", "When closing the window")}>
        <ForgeSelect
          aria-label={t("Ao fechar a janela", "When closing the window")}
          value={settings.closeBehavior ?? "ask"}
          onChange={(e) => void patchSettings({ closeBehavior: e.target.value as CloseBehavior })}
        >
          <option value="ask">{t("Perguntar", "Ask")}</option>
          <option value="tray">{t("Continuar perto do relógio", "Keep running in the tray")}</option>
          <option value="exit">{t("Encerrar o app", "Quit the app")}</option>
        </ForgeSelect>
      </SurfaceRow>
      <SurfaceToggleRow
        label={t("Confirmar antes de sair durante uma build", "Confirm before quitting during a build")}
        checked={settings.confirmBeforeExitWhileRunning !== false}
        onChange={(v) => void patchSettings({ confirmBeforeExitWhileRunning: v })}
      />
      <SurfaceToggleRow
        label={t("Abrir junto com o Windows", "Open with Windows")}
        checked={Boolean(settings.launchOnStartup)}
        onChange={(v) => void patchSettings({ launchOnStartup: v })}
      />
      <SurfaceToggleRow
        label={t("Abrir sem mostrar a janela", "Open without showing the window")}
        hint={t("Fica só o ícone perto do relógio.", "Only the icon near the clock appears.")}
        checked={Boolean(settings.startInTray)}
        onChange={(v) => void patchSettings({ startInTray: v })}
      />
      <SurfaceToggleRow
        label={t("Parar a fila quando uma build falhar", "Stop the queue when a build fails")}
        checked={buildQueue.queue.stopOnFailure}
        onChange={(v) => void buildQueue.setStopOnFailure(v)}
      />
      <SurfaceRow label={t("Builds guardadas no histórico", "Builds kept in the history")}>
        <DraftTextField
          type="number"
          aria-label={t("Builds guardadas no histórico", "Builds kept in the history")}
          min={MIN_HISTORY_ENTRIES}
          max={MAX_HISTORY_ENTRIES}
          value={String(settings.maxHistoryEntries)}
          onCommit={saveHistoryLimit}
          className="!w-[104px]"
        />
      </SurfaceRow>
    </SurfaceDisclosure>
  );
};
