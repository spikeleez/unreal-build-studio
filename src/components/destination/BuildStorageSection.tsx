import React, { useState } from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { OutputConfig, OutputRetentionPolicy } from "../../types/models";
import { displayVersion, formatBytes } from "../../utils/format";
import { countOf } from "../../utils/plural";
import {
  ForgeButton,
  ForgeCheckbox,
  ForgeConfirmDialog,
  ForgeSelect,
  ForgeTextField,
} from "../ForgeUI";
import { SurfaceDisclosure, SurfaceRow } from "../surface/ForgeSurface";

const MAX_KEPT_BUILDS = 50;

/** How many builds stay on this PC, and the ones that can go now. */
export const BuildStorageSection: React.FC<{
  config: OutputConfig;
  onPatch: (partial: Partial<OutputConfig>) => void;
}> = ({ config, onPatch }) => {
  const { t, lang } = useI18n();
  const { diskInfo, history, setHistory, profile, settings, refreshDiskAndSdk, showToast } =
    useWorkspace();
  const [unselected, setUnselected] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const latestSuccessId =
    history.find((entry) => entry.status === "success" && entry.outputSizeBytes > 0)?.id ?? null;
  const items = diskInfo?.items ?? [];
  const removable = items.filter((item) => !item.pinned && item.historyId !== latestSuccessId);
  const selected = removable.filter((item) => !unselected.has(item.historyId));
  const selectedBytes = selected.reduce((sum, item) => sum + item.sizeBytes, 0);

  const toggle = (historyId: string) => {
    const next = new Set(unselected);
    if (!next.delete(historyId)) next.add(historyId);
    setUnselected(next);
  };

  const deleteSelected = async () => {
    setDeleting(true);
    try {
      const result = await api.deleteBuildArtifacts(selected.map((item) => item.historyId));
      showToast(
        result.errors.length > 0
          ? result.errors.join(" ")
          : t(
              `${formatBytes(result.freedBytes, lang)} liberados.`,
              `${formatBytes(result.freedBytes, lang)} freed.`
            )
      );
      setHistory(await api.listBuildHistory());
      void refreshDiskAndSdk(profile, settings);
    } catch (e) {
      showToast(String(e));
    } finally {
      setDeleting(false);
      setConfirming(false);
    }
  };

  return (
    <SurfaceDisclosure
      id="destination_storage"
      title={t("Espaço no PC", "PC storage")}
      summary={
        diskInfo
          ? t(
              `${formatBytes(diskInfo.trackedBuildsBytes, lang)} em builds, ${formatBytes(diskInfo.freeBytes, lang)} livres`,
              `${formatBytes(diskInfo.trackedBuildsBytes, lang)} in builds, ${formatBytes(diskInfo.freeBytes, lang)} free`
            )
          : undefined
      }
      flush
    >
      <SurfaceRow label={t("Depois de cada build", "After each build")}>
        <ForgeSelect
          aria-label={t("Depois de cada build", "After each build")}
          value={config.retentionPolicy}
          onChange={(e) => onPatch({ retentionPolicy: e.target.value as OutputRetentionPolicy })}
        >
          <option value="keep_all">{t("Manter todas", "Keep all")}</option>
          <option value="keep_last_n">{t("Manter as últimas", "Keep the latest")}</option>
          <option value="replace_previous">{t("Substituir a anterior", "Replace the previous")}</option>
        </ForgeSelect>
      </SurfaceRow>
      {config.retentionPolicy === "keep_last_n" && (
        <SurfaceRow label={t("Quantas manter", "How many to keep")}>
          <ForgeTextField
            type="number"
            aria-label={t("Quantas manter", "How many to keep")}
            min={1}
            max={MAX_KEPT_BUILDS}
            value={config.keepLastCount}
            onChange={(e) =>
              onPatch({
                keepLastCount: Math.min(MAX_KEPT_BUILDS, Math.max(1, Number(e.target.value) || 1)),
              })
            }
            className="!w-[96px]"
          />
        </SurfaceRow>
      )}
      {removable.length > 0 && (
        <div className="px-[14px] py-[12px] flex flex-col gap-[10px]">
          <div className="max-h-[220px] overflow-y-auto flex flex-col gap-[8px]">
            {removable.map((item) => (
              <div key={item.historyId} className="flex items-center justify-between gap-[12px]">
                <ForgeCheckbox
                  checked={!unselected.has(item.historyId)}
                  onChange={() => toggle(item.historyId)}
                  label={`${item.projectName} ${displayVersion(item.version)} #${item.buildNumber}`}
                />
                <span className="shrink-0 text-[12px] leading-[16px] text-[var(--label-secondary)]">
                  {formatBytes(item.sizeBytes, lang)}
                </span>
              </div>
            ))}
          </div>
          <div className="flex justify-end">
            <ForgeButton
              size="sm"
              variant="danger"
              disabled={selected.length === 0}
              onClick={() => setConfirming(true)}
            >
              {t(
                `Apagar e liberar ${formatBytes(selectedBytes, lang)}`,
                `Delete and free ${formatBytes(selectedBytes, lang)}`
              )}
            </ForgeButton>
          </div>
        </div>
      )}
      <ForgeConfirmDialog
        open={confirming}
        busy={deleting}
        title={t(
          `Apagar ${countOf(selected.length, "build", "builds")} deste PC?`,
          `Delete ${countOf(selected.length, "build", "builds")} from this PC?`
        )}
        message={t(
          "Pastas e .zip somem de vez. O histórico, os logs e o que já está na Steam ou no Drive continuam.",
          "Folders and .zip files are gone for good. History, logs and what is already on Steam or Drive stay."
        )}
        confirmLabel={t("Apagar", "Delete")}
        cancelLabel={t("Cancelar", "Cancel")}
        onConfirm={() => void deleteSelected()}
        onCancel={() => setConfirming(false)}
      />
    </SurfaceDisclosure>
  );
};
