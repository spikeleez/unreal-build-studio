import React, { useState } from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { UnrealBuildConfig } from "../../types/models";
import { ForgeFieldLabel, ForgeSelect, ForgeTextField } from "../ForgeUI";
import { SurfaceDisclosure } from "../surface/ForgeSurface";

type TextKey =
  | "ubtArgs"
  | "additionalBuildOptions"
  | "additionalCookerOptions"
  | "additionalPakOptions"
  | "cmdline";
type KeyFileKey = "signPakKeyFile" | "packageEncryptionKeyFile";

const TEXT_ARGUMENTS: readonly { key: TextKey; label: { pt: string; en: string }; example: string }[] = [
  { key: "cmdline", label: { pt: "Linha de comando do jogo", en: "Game command line" }, example: "-Messaging" },
  { key: "ubtArgs", label: { pt: "UnrealBuildTool", en: "UnrealBuildTool" }, example: "-MaxParallelActions=8" },
  { key: "additionalBuildOptions", label: { pt: "Compilação", en: "Compilation" }, example: "-WarningsAsErrors" },
  { key: "additionalCookerOptions", label: { pt: "Cook", en: "Cook" }, example: "-CookSinglePackage" },
  { key: "additionalPakOptions", label: { pt: "Pak", en: "Pak" }, example: "-compressionlevel=6" },
];

const KEY_FILES: readonly { key: KeyFileKey; label: { pt: string; en: string } }[] = [
  { key: "signPakKeyFile", label: { pt: "Chave que assina os .pak", en: "Key that signs the .pak files" } },
  { key: "packageEncryptionKeyFile", label: { pt: "Chave de criptografia do pacote", en: "Package encryption key" } },
];

const I18N_PRESETS = ["English", "EFIGS", "EFIS", "All"] as const;

export interface UnrealConfigSectionProps {
  config: UnrealBuildConfig;
  onPatch: (partial: Partial<UnrealBuildConfig>) => void;
}

export const UnrealArgumentsSection: React.FC<UnrealConfigSectionProps> = ({ config, onPatch }) => {
  const { t } = useI18n();
  const filled = TEXT_ARGUMENTS.filter(({ key }) => config[key].trim()).length;

  return (
    <SurfaceDisclosure
      id="unreal_arguments"
      title={t("Argumentos extras", "Extra arguments")}
      summary={filled === 0 ? t("Nenhum", "None") : String(filled)}
    >
      {TEXT_ARGUMENTS.map(({ key, label, example }) => (
        <ForgeFieldLabel key={key} label={t(label.pt, label.en)}>
          <ForgeTextField
            aria-label={t(label.pt, label.en)}
            value={config[key]}
            onChange={(e) => onPatch({ [key]: e.target.value })}
            placeholder={example}
          />
        </ForgeFieldLabel>
      ))}
    </SurfaceDisclosure>
  );
};

export const UnrealLocalizationRows: React.FC<UnrealConfigSectionProps> = ({ config, onPatch }) => {
  const { t } = useI18n();
  return (
    <div className="px-[14px] py-[12px] grid grid-cols-1 sm:grid-cols-2 gap-[12px]">
      <ForgeFieldLabel label={t("Idiomas", "Languages")}>
        <ForgeTextField
          aria-label={t("Idiomas", "Languages")}
          value={config.culturesToCook}
          onChange={(e) => onPatch({ culturesToCook: e.target.value })}
          placeholder="pt-BR+en"
        />
      </ForgeFieldLabel>
      <ForgeFieldLabel label={t("Pacote de internacionalização", "Internationalization preset")}>
        <ForgeSelect
          aria-label={t("Pacote de internacionalização", "Internationalization preset")}
          value={config.i18nPreset}
          onChange={(e) => onPatch({ i18nPreset: e.target.value })}
        >
          <option value="">{t("Do projeto", "From project")}</option>
          {I18N_PRESETS.map((preset) => (
            <option key={preset} value={preset}>
              {preset}
            </option>
          ))}
        </ForgeSelect>
      </ForgeFieldLabel>
    </div>
  );
};

export const UnrealSigningSection: React.FC<UnrealConfigSectionProps> = ({ config, onPatch }) => {
  const { t } = useI18n();
  const { profile, profileSecrets, setProfileSecrets, showToast } = useWorkspace();
  const [password, setPassword] = useState("");
  const configured = KEY_FILES.some(({ key }) => config[key].trim());

  const pickKeyFile = async (key: KeyFileKey) => {
    const file = await api.pickFile(t("Escolher o arquivo da chave", "Pick the key file"), [
      { name: t("Chave", "Key"), extensions: ["json", "txt", "key"] },
    ]);
    if (file) onPatch({ [key]: file });
  };

  const savePassword = async () => {
    try {
      setProfileSecrets(await api.updateProfileSecrets(profile.id, { pakSignPassword: password }));
      setPassword("");
      showToast(t("Senha da chave guardada neste PC.", "Key password saved on this PC."));
    } catch (e) {
      showToast(String(e));
    }
  };

  return (
    <SurfaceDisclosure
      id="unreal_signing"
      title={t("Assinatura e criptografia", "Signing and encryption")}
      summary={configured ? t("Configurado", "Configured") : t("Não usa", "Not used")}
    >
      {KEY_FILES.map(({ key, label }) => (
        <ForgeFieldLabel key={key} label={t(label.pt, label.en)}>
          <ForgeTextField
            aria-label={t(label.pt, label.en)}
            value={config[key]}
            onChange={(e) => onPatch({ [key]: e.target.value })}
            placeholder="CryptoKeys.json"
            actionLabel={t("Procurar…", "Browse…")}
            onAction={() => void pickKeyFile(key)}
          />
        </ForgeFieldLabel>
      ))}
      <ForgeFieldLabel
        label={t("Senha da chave", "Key password")}
        hint={t(
          "Fica criptografada neste PC e nunca aparece em logs nem na configuração exportada.",
          "Stays encrypted on this PC and never shows in logs or in the exported configuration."
        )}
      >
        <ForgeTextField
          type="password"
          aria-label={t("Senha da chave", "Key password")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={profileSecrets.hasPakSignPassword ? "••••••••" : t("Opcional", "Optional")}
          actionLabel={t("Guardar", "Save")}
          actionDisabled={!password.trim()}
          onAction={() => void savePassword()}
        />
      </ForgeFieldLabel>
    </SurfaceDisclosure>
  );
};
