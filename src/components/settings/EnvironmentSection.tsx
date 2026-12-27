import React from "react";
import { FolderCog, Loader2, Plus, Radar, Trash2 } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { GlobalSettings, IdeInstallation } from "../../types/models";
import { fileStem } from "../../utils/paths";
import { countOf } from "../../utils/plural";
import { DraftTextField } from "../DraftTextField";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeButton } from "../ForgeUI";
import { SurfaceDisclosure, SurfaceRow, SurfaceToggleRow } from "../surface/ForgeSurface";
import type { SettingsSectionProps } from "./settingsSection";
import { useSettingsEditor } from "./useSettingsEditor";

type FolderSetting = keyof Pick<GlobalSettings, "defaultBuildsRoot" | "defaultWorktreeRoot">;

const DEFAULT_IDE_ARGS = '"{uproject}"';

const CustomIdeRow: React.FC<{
  ide: IdeInstallation;
  onChange: (next: IdeInstallation) => void;
  onRemove: () => void;
}> = ({ ide, onChange, onRemove }) => {
  const { t } = useI18n();
  return (
    <SurfaceRow label={ide.name} hint={ide.executablePath} stacked>
      <DraftTextField
        aria-label={t("Nome do editor", "Editor name")}
        value={ide.name}
        onCommit={(name) => name.trim() && onChange({ ...ide, name: name.trim() })}
      />
      <DraftTextField
        aria-label={t("Argumentos", "Arguments")}
        title={t(
          "{uproject} vira o caminho do .uproject e {projectDir}, a pasta do projeto.",
          "{uproject} becomes the .uproject path and {projectDir}, the project folder."
        )}
        value={ide.argsTemplate}
        onCommit={(args) => onChange({ ...ide, argsTemplate: args.trim() || DEFAULT_IDE_ARGS })}
      />
      <ForgeIconButton label={t(`Remover ${ide.name}`, `Remove ${ide.name}`)} onClick={onRemove}>
        <Trash2 className="w-[14px] h-[14px]" />
      </ForgeIconButton>
    </SurfaceRow>
  );
};

export const EnvironmentSection: React.FC<SettingsSectionProps> = ({ revealed }) => {
  const { t } = useI18n();
  const { discoverEnvironment, engines, ides, rescanEnvironment, rescanning } = useWorkspace();
  const { settings, patchSettings } = useSettingsEditor();
  const detectedIdes = ides.filter((ide) => ide.detected);

  const changeCustomIdes = async (customIdes: IdeInstallation[]) => {
    await patchSettings({ customIdes });
    await discoverEnvironment();
  };

  const addIde = async () => {
    const executablePath = await api.pickFile(t("Escolher o editor de código", "Pick the code editor"), [
      { name: t("Programa", "Program"), extensions: ["exe"] },
    ]);
    if (!executablePath) return;
    await changeCustomIdes([
      ...settings.customIdes,
      {
        id: `custom-${Date.now()}`,
        name: fileStem(executablePath),
        kind: "custom",
        executablePath,
        argsTemplate: DEFAULT_IDE_ARGS,
        detected: false,
      },
    ]);
  };

  const renderFolder = (key: FolderSetting, label: string, hint?: string) => (
    <SurfaceRow label={label} hint={hint} stacked>
      <DraftTextField
        aria-label={label}
        value={settings[key]}
        onCommit={(path) => void patchSettings({ [key]: path.trim() })}
        actionLabel={t("Procurar…", "Browse…")}
        onAction={() =>
          void api.pickFolder(label, settings[key] || undefined).then((path) => {
            if (path) void patchSettings({ [key]: path });
          })
        }
      />
    </SurfaceRow>
  );

  return (
    <SurfaceDisclosure
      id="settings_environment"
      title={t("Unreal, pastas e editores", "Unreal, folders and editors")}
      summary={countOf(engines.length, "engine", "engines")}
      icon={<FolderCog className="w-[15px] h-[15px]" />}
      revealed={revealed}
      flush
    >
      <SurfaceRow
        label={t("Engines e editores instalados", "Installed engines and editors")}
        hint={
          [...engines.map((engine) => `UE ${engine.version}`), ...detectedIdes.map((ide) => ide.name)].join(
            ", "
          ) || t("Nada encontrado ainda.", "Nothing found yet.")
        }
      >
        <ForgeButton size="sm" disabled={rescanning} onClick={() => void rescanEnvironment()}>
          {rescanning ? (
            <Loader2 className="w-[13px] h-[13px] animate-spin" />
          ) : (
            <Radar className="w-[13px] h-[13px]" />
          )}
          {t("Procurar de novo", "Search again")}
        </ForgeButton>
      </SurfaceRow>
      <SurfaceToggleRow
        label={t("Compilar C++ ao abrir o projeto na Unreal", "Compile C++ when opening the project in Unreal")}
        hint={t("Só quando o código mudou desde a última vez.", "Only when the code changed since the last time.")}
        checked={settings.autoCompileCppOnEditorLaunch !== false}
        onChange={(v) => void patchSettings({ autoCompileCppOnEditorLaunch: v })}
      />
      {renderFolder(
        "defaultBuildsRoot",
        t("Pasta padrão das builds", "Default build folder"),
        t("Para projetos sem uma pasta própria.", "For projects without a folder of their own.")
      )}
      {renderFolder(
        "defaultWorktreeRoot",
        t("Pasta das cópias de branches", "Folder for branch copies"),
        t(
          "Onde fica o código das branches que você builda sem trocar a sua.",
          "Holds the code of branches you build without switching yours."
        )
      )}
      {settings.customIdes.map((ide) => (
        <CustomIdeRow
          key={ide.id}
          ide={ide}
          onChange={(next) =>
            void changeCustomIdes(
              settings.customIdes.map((item) => (item.id === next.id ? next : item))
            )
          }
          onRemove={() =>
            void changeCustomIdes(settings.customIdes.filter((item) => item.id !== ide.id))
          }
        />
      ))}
      <SurfaceRow label={t("Outro editor de código", "Another code editor")}>
        <ForgeButton size="sm" onClick={() => void addIde()}>
          <Plus className="w-[13px] h-[13px]" />
          {t("Adicionar", "Add")}
        </ForgeButton>
      </SurfaceRow>
    </SurfaceDisclosure>
  );
};
