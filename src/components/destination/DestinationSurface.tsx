import React from "react";
import { FolderOpen, HardDrive } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useI18n } from "../../i18n";
import type { OutputConfig, OutputDestinationMode } from "../../types/models";
import { validateRootDirectoryInput } from "../../utils/outputPattern";
import { BrandIconDrive } from "../BrandIcons";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeSegmentedControl, type ForgeSegmentedOption } from "../ForgeSegmentedControl";
import { ForgeButton, ForgeTextField } from "../ForgeUI";
import {
  SurfaceAdvanced,
  SurfaceBody,
  SurfaceRow,
  SurfaceRows,
  SurfaceSection,
  SurfaceToggleRow,
} from "../surface/ForgeSurface";
import { BuildStorageSection } from "./BuildStorageSection";
import { CloudFolderSection } from "./CloudFolderSection";
import { resolveCloudTarget } from "./cloudTarget";
import { describeDestination } from "./destinationModel";
import { PatternIssue } from "./OutputNamingEditor";
import { OutputNamingSection } from "./OutputNamingSection";

type FolderKey = "outputRootDir" | "zipOutputDir";

export const DestinationSurface: React.FC<SurfaceProps<"destination">> = () => {
  const { t } = useI18n();
  const {
    changeProfile,
    isRunning,
    openSurface,
    previewOutDir,
    previewRootDir,
    profile,
    refreshDiskAndSdk,
    settings,
    showToast,
    startPipeline,
  } = useWorkspace();

  const config = profile.outputConfig;
  const target = resolveCloudTarget(profile);
  const destination = describeDestination(profile, settings, t);
  const inCloud = destination.kind === "google_drive";
  const keepsLocalCopy = !inCloud || !target.deleteLocalAfterUpload;
  const copyTargets = settings.storageTargets ?? [];
  const copyTargetIds = config.storageTargetIds ?? [];

  const patch = (partial: Partial<OutputConfig>) =>
    changeProfile({ ...profile, outputConfig: { ...config, ...partial } });

  const selectMode = (mode: OutputDestinationMode) => {
    const firstCloudSetup = mode === "google_drive" && !target.accountId && !target.driveId;
    patch({
      cloudTarget: {
        ...target,
        mode,
        ...(firstCloudSetup ? { deleteLocalAfterUpload: true } : {}),
      },
      ...(mode === "google_drive" ? { createZip: true } : {}),
    });
  };

  const pickFolder = async (key: FolderKey) => {
    const folder = await api.pickFolder(
      t("Escolher pasta", "Pick a folder"),
      config[key] || config.outputRootDir || settings.defaultBuildsRoot || undefined
    );
    if (!folder) return;
    const next = { ...profile, outputConfig: { ...config, [key]: folder } };
    changeProfile(next);
    if (key === "outputRootDir") void refreshDiskAndSdk(next, settings);
  };

  const modes: readonly ForgeSegmentedOption<OutputDestinationMode>[] = [
    {
      id: "manual",
      label: (
        <span className="inline-flex items-center gap-[7px]">
          <HardDrive className="w-[13px] h-[13px]" />
          {t("Neste PC", "This PC")}
        </span>
      ),
    },
    {
      id: "google_drive",
      label: (
        <span className="inline-flex items-center gap-[7px]">
          <BrandIconDrive className="w-[13px] h-[13px]" />
          Google Drive
        </span>
      ),
    },
  ];

  return (
    <SurfaceBody>
      <SurfaceSection>
        <ForgeSegmentedControl
          layoutId="destination-mode"
          label={t("Destino das builds", "Build destination")}
          options={modes}
          value={destination.kind}
          onChange={selectMode}
        />
        {inCloud && (
          <CloudFolderSection
            accounts={settings.cloudAccounts ?? []}
            target={target}
            onChange={(next) => patch({ cloudTarget: next })}
            onConnect={() =>
              openSurface("settings", { params: { section: "accounts" }, returnTo: "destination" })
            }
          />
        )}
        {keepsLocalCopy && (
          <SurfaceRows>
            <SurfaceRow
              label={inCloud ? t("Cópia no PC", "PC copy") : t("Pasta", "Folder")}
              stacked
            >
              <ForgeTextField
                aria-label={t("Pasta das builds no PC", "Build folder on the PC")}
                value={config.outputRootDir}
                onChange={(e) => patch({ outputRootDir: e.target.value })}
                placeholder={previewRootDir || destination.path}
                actionLabel={t("Procurar…", "Browse…")}
                onAction={() => void pickFolder("outputRootDir")}
              />
              <ForgeIconButton
                label={t("Abrir no Explorer", "Open in Explorer")}
                disabled={!previewRootDir}
                onClick={() =>
                  void api.openFolderInExplorer(previewRootDir).catch((e) => showToast(String(e)))
                }
              >
                <FolderOpen className="w-[16px] h-[16px]" />
              </ForgeIconButton>
            </SurfaceRow>
            {!inCloud && (
              <SurfaceToggleRow
                label={t("Gerar .zip", "Create a .zip")}
                checked={config.createZip}
                onChange={(v) => patch({ createZip: v })}
              />
            )}
            {config.createZip && (
              <SurfaceToggleRow
                label={t("Guardar só o .zip", "Keep only the .zip")}
                hint={t("A pasta solta é apagada no fim.", "The loose folder is deleted at the end.")}
                checked={config.deleteFolderAfterZip !== false}
                onChange={(v) => patch({ deleteFolderAfterZip: v })}
              />
            )}
          </SurfaceRows>
        )}
        {validateRootDirectoryInput(config.outputRootDir).map((issue) => (
          <PatternIssue key={issue.messagePt} issue={issue} />
        ))}
      </SurfaceSection>

      <OutputNamingSection config={config} destination={destination} onPatch={patch} />

      <SurfaceSection>
        <div className="flex flex-col gap-[8px]">
          {copyTargets.length > 0 && (
            <SurfaceRows>
              {copyTargets.map((copyTarget) => (
                <SurfaceToggleRow
                  key={copyTarget.id}
                  label={t(`Copiar para ${copyTarget.label}`, `Copy to ${copyTarget.label}`)}
                  hint={copyTarget.rootPath}
                  disabled={!copyTarget.enabled}
                  checked={copyTargetIds.includes(copyTarget.id)}
                  onChange={(v) =>
                    patch({
                      storageTargetIds: v
                        ? [...copyTargetIds, copyTarget.id]
                        : copyTargetIds.filter((id) => id !== copyTarget.id),
                    })
                  }
                />
              ))}
            </SurfaceRows>
          )}
          <BuildStorageSection config={config} onPatch={patch} />
          {keepsLocalCopy && (
            <SurfaceAdvanced id="destination" flush>
              <SurfaceRow
                label={t("Guardar o .zip em outra pasta", "Keep the .zip in another folder")}
                stacked
              >
                <ForgeTextField
                  aria-label={t("Pasta do .zip", ".zip folder")}
                  value={config.zipOutputDir}
                  onChange={(e) => patch({ zipOutputDir: e.target.value })}
                  placeholder={t("Junto da build", "Next to the build")}
                  actionLabel={t("Procurar…", "Browse…")}
                  onAction={() => void pickFolder("zipOutputDir")}
                />
              </SurfaceRow>
              <SurfaceRow
                label={t("Compactar a build que já está na pasta", "Zip the build already in the folder")}
                hint={previewOutDir}
              >
                <ForgeButton
                  size="sm"
                  disabled={isRunning || !previewOutDir}
                  onClick={() => void startPipeline("zip_only", previewOutDir, profile)}
                >
                  {t("Compactar", "Zip")}
                </ForgeButton>
              </SurfaceRow>
            </SurfaceAdvanced>
          )}
        </div>
      </SurfaceSection>
    </SurfaceBody>
  );
};
