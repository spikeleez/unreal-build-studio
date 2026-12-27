import React, { useEffect, useState } from "react";
import { HardDrive } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { DEFAULT_OUTPUT_CHANNELS, type OutputConfig, type OutputPreset } from "../../types/models";
import { BrandIconDrive } from "../BrandIcons";
import { ForgeSelect } from "../ForgeUI";
import { SurfaceAdvanced, SurfaceRow, SurfaceRows, SurfaceSection } from "../surface/ForgeSurface";
import type { DestinationSummary } from "./destinationModel";
import { OutputNamingEditor } from "./OutputNamingEditor";
import { buildOutputTree, listDetachedZips } from "./outputTree";
import { OutputTreePreview } from "./OutputTreePreview";

const CUSTOM_PRESET = "custom";

function matchesPreset(config: OutputConfig, preset: OutputPreset): boolean {
  return (
    Boolean(config.organizeBuilds) === preset.organizeBuilds &&
    (!preset.organizeBuilds || config.organizationPattern === preset.organizationPattern) &&
    config.folderNamePattern === preset.folderNamePattern &&
    config.zipNamePattern === preset.zipNamePattern
  );
}

export const OutputNamingSection: React.FC<{
  config: OutputConfig;
  destination: DestinationSummary;
  onPatch: (partial: Partial<OutputConfig>) => void;
}> = ({ config, destination, onPatch }) => {
  const { t } = useI18n();
  const { persistSettings, previewConfigLayouts, previewRootDir, settings } = useWorkspace();
  const [presets, setPresets] = useState<OutputPreset[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .listOutputPresets()
      .then((list) => {
        if (!cancelled) setPresets(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const inCloud = destination.kind === "google_drive";
  const producesZip = config.createZip || inCloud;
  const keepsFolder = !inCloud && !(config.createZip && config.deleteFolderAfterZip !== false);
  const layouts = previewConfigLayouts.map((entry) => entry.layout);
  const treeOptions = { keepsFolder, producesZip };
  const knownChannels = settings.outputChannels?.length
    ? settings.outputChannels
    : DEFAULT_OUTPUT_CHANNELS;
  const activePreset = presets.find((preset) => matchesPreset(config, preset));

  const applyPreset = (id: string) => {
    const preset = presets.find((option) => option.id === id);
    if (!preset) return;
    onPatch({
      organizeBuilds: preset.organizeBuilds,
      ...(preset.organizeBuilds ? { organizationPattern: preset.organizationPattern } : {}),
      folderNamePattern: preset.folderNamePattern,
      zipNamePattern: preset.zipNamePattern,
    });
  };

  return (
    <SurfaceSection title={t("Nomes e pastas", "Names and folders")}>
      <OutputTreePreview
        rootIcon={
          inCloud ? (
            <BrandIconDrive className="w-[13px] h-[13px]" />
          ) : (
            <HardDrive className="w-[13px] h-[13px]" />
          )
        }
        rootLabel={inCloud ? destination.path : previewRootDir || destination.path}
        nodes={buildOutputTree(layouts, treeOptions)}
        detachedZips={inCloud ? [] : listDetachedZips(layouts, treeOptions)}
      />
      <SurfaceRows>
        <SurfaceRow
          label={t("Organização", "Layout")}
          hint={activePreset && t(activePreset.descriptionPt, activePreset.descriptionEn)}
        >
          <ForgeSelect
            aria-label={t("Organização", "Layout")}
            value={activePreset?.id ?? CUSTOM_PRESET}
            onChange={(e) => applyPreset(e.target.value)}
          >
            {!activePreset && (
              <option value={CUSTOM_PRESET}>{t("Personalizada", "Custom")}</option>
            )}
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {t(preset.namePt, preset.nameEn)}
              </option>
            ))}
          </ForgeSelect>
        </SurfaceRow>
      </SurfaceRows>
      <SurfaceAdvanced
        id="destination_naming"
        title={t("Personalizar nomes", "Customize names")}
      >
        <OutputNamingEditor
          config={config}
          knownChannels={knownChannels}
          onAddChannel={(channel) =>
            void persistSettings({ ...settings, outputChannels: [...knownChannels, channel] })
          }
          producesZip={producesZip}
          keepsFolder={keepsFolder}
          onPatch={onPatch}
        />
      </SurfaceAdvanced>
    </SurfaceSection>
  );
};
