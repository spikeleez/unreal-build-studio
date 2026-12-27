import React, { useState } from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useVersionOutlook } from "../../app/hooks/useVersionOutlook";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useI18n } from "../../i18n";
import type { SmartIncrementMode, VersionConfig } from "../../types/models";
import { formatVersionString } from "../../utils/format";
import { ForgeButton, ForgeSelect, ForgeSwitch } from "../ForgeUI";
import { DraftTextField } from "../steam/DraftTextField";
import { SurfaceAdvanced, SurfaceBody, SurfaceRow, SurfaceRows, SurfaceSection } from "../surface/ForgeSurface";

const CUSTOM_FORMAT = "custom";
const FORMATS: { template: string; example: string }[] = [
  { template: "{major}.{minor}.{patch}.{build}", example: "1.2.3.45" },
  { template: "{major}.{minor}.{patch}", example: "1.2.3" },
  { template: "{major}.{minor}.{build}", example: "1.2.45" },
  { template: "{major}.{minor}", example: "1.2" },
];
const FIELD = "w-[190px] max-w-full";

/** How versions are written and which part moves. Which version comes next is chosen in the card. */
export const VersionSurface: React.FC<SurfaceProps<"version">> = () => {
  const { t } = useI18n();
  const { history, profile, changeProfile, showToast } = useWorkspace();
  const config = profile.versionConfig;
  const lastBuildId = history.find((entry) => entry.profileId === profile.id)?.id;
  const { outlook } = useVersionOutlook(profile, `${lastBuildId}`);
  const [writingIni, setWritingIni] = useState(false);
  const isKnownFormat = FORMATS.some((format) => format.template === config.versionTemplate);
  const [customFormat, setCustomFormat] = useState(!isKnownFormat);

  const patchConfig = (partial: Partial<VersionConfig>) =>
    changeProfile({ ...profile, versionConfig: { ...config, ...partial } });

  const next = outlook?.next ?? formatVersionString(profile);

  const writeIni = async () => {
    setWritingIni(true);
    try {
      const written = await api.syncVersionIniNow(profile.uprojectPath, next);
      showToast(
        written
          ? t(`Versão ${next} gravada no DefaultGame.ini.`, `Version ${next} written to DefaultGame.ini.`)
          : t("Config/DefaultGame.ini não encontrado.", "Config/DefaultGame.ini not found.")
      );
    } catch (e) {
      showToast(String(e));
    } finally {
      setWritingIni(false);
    }
  };

  return (
    <SurfaceBody>
      <SurfaceSection
        action={
          <span className="text-[12px] leading-[16px] text-[var(--label-secondary)]">
            {t("Próxima build:", "Next build:")}{" "}
            <span className="font-semibold tabular-nums text-[var(--label-primary)]">{next}</span>
          </span>
        }
      >
        <SurfaceRows>
          <SurfaceRow label={t("Formato", "Format")}>
            <div className={`${FIELD} flex flex-col gap-[8px]`}>
              <ForgeSelect
                aria-label={t("Formato da versão", "Version format")}
                value={customFormat ? CUSTOM_FORMAT : config.versionTemplate}
                onChange={(e) => {
                  const isCustom = e.target.value === CUSTOM_FORMAT;
                  setCustomFormat(isCustom);
                  if (!isCustom) patchConfig({ versionTemplate: e.target.value });
                }}
              >
                {FORMATS.map((format) => (
                  <option key={format.template} value={format.template}>
                    {format.example}
                  </option>
                ))}
                <option value={CUSTOM_FORMAT}>{t("Personalizado", "Custom")}</option>
              </ForgeSelect>
              {customFormat && (
                <DraftTextField
                  aria-label={t("Formato personalizado", "Custom format")}
                  spellCheck={false}
                  value={config.versionTemplate}
                  placeholder="{major}.{minor}.{patch}.{build}"
                  onCommit={(versionTemplate) => patchConfig({ versionTemplate })}
                />
              )}
            </div>
          </SurfaceRow>
          <SurfaceRow
            label={t("Etapa", "Stage")}
            hint={t("Fica no fim da versão: dev, alpha, rc.1.", "Goes at the end of the version: dev, alpha, rc.1.")}
          >
            <div className={FIELD}>
              <DraftTextField
                aria-label={t("Etapa da versão", "Version stage")}
                spellCheck={false}
                value={config.preRelease}
                placeholder={t("nenhuma", "none")}
                onCommit={(preRelease) => patchConfig({ preRelease: preRelease.trim() })}
              />
            </div>
          </SurfaceRow>
          <SurfaceRow label={t("Cada build avança", "Each build advances")}>
            <div className={FIELD}>
              <ForgeSelect
                aria-label={t("Parte da versão que cada build avança", "Part of the version each build advances")}
                value={config.smartIncrementMode === "manual" ? "build_only" : config.smartIncrementMode}
                onChange={(e) => patchConfig({ smartIncrementMode: e.target.value as SmartIncrementMode })}
              >
                <option value="build_only">{t("O último número", "The last number")}</option>
                <option value="auto_patch">Patch (1.2.3)</option>
                <option value="auto_minor">Minor (1.3.0)</option>
                <option value="auto_major">Major (2.0.0)</option>
              </ForgeSelect>
            </div>
          </SurfaceRow>
        </SurfaceRows>
      </SurfaceSection>

      <SurfaceAdvanced id="version">
        <SurfaceRows>
          <SurfaceRow
            label={t("Gravar a versão no jogo", "Write the version into the game")}
            hint={t(
              "Atualiza ProjectVersion no DefaultGame.ini antes de compilar.",
              "Updates ProjectVersion in DefaultGame.ini before compiling."
            )}
          >
            <ForgeButton size="sm" disabled={writingIni} onClick={() => void writeIni()}>
              {t("Gravar agora", "Write now")}
            </ForgeButton>
            <ForgeSwitch
              ariaLabel={t("Gravar a versão no jogo", "Write the version to the game")}
              checked={config.syncToDefaultGameIni}
              onChange={(syncToDefaultGameIni) => patchConfig({ syncToDefaultGameIni })}
              showStateText={false}
            />
          </SurfaceRow>
          <SurfaceRow stacked label={t("Descrição da build na Steam", "Build description on Steam")}>
            <DraftTextField
              aria-label={t("Descrição da build na Steam", "Build description on Steam")}
              value={config.steamDescTemplate}
              placeholder="v{version} (Build #{build}) | {branch}@{shortCommit}"
              onCommit={(steamDescTemplate) => patchConfig({ steamDescTemplate })}
            />
          </SurfaceRow>
          <SurfaceRow
            stacked
            label={t("Novidades da build", "What is new in the build")}
            hint={t("Vai nas notificações enviadas pelo projeto.", "Goes in the notifications the project sends.")}
          >
            <DraftTextField
              aria-label={t("Novidades da build", "What is new in the build")}
              value={config.releaseNotes ?? ""}
              onCommit={(releaseNotes) => patchConfig({ releaseNotes })}
            />
          </SurfaceRow>
        </SurfaceRows>
      </SurfaceAdvanced>
    </SurfaceBody>
  );
};
