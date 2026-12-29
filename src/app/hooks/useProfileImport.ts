import { useCallback, useState } from "react";
import { api } from "../../api/tauri";
import type {
  BuildProfile,
  ProfileImportPreview,
  VersionLedger,
} from "../../types/models";

/** An imported file may know of builds this PC never saw, and the other way around. */
function newestLedger(
  imported: VersionLedger | null | undefined,
  local: VersionLedger | null | undefined
): VersionLedger | null {
  if (!imported || !local) return imported ?? local ?? null;
  return local.lastBuildNumber > imported.lastBuildNumber ? local : imported;
}

export interface ProfileImportCommit {
  updatesExisting: boolean;
  uprojectPath: string;
  outputRootDir: string;
  cloudAccountId: string;
  webhookUrls: Record<string, string>;
}

export interface ProfileImportState {
  open: boolean;
  loading: boolean;
  applying: boolean;
  preview: ProfileImportPreview | null;
  openFilePickerAndPreview: () => Promise<void>;
  dismiss: () => void;
  apply: (commit: ProfileImportCommit) => Promise<void>;
}

export function useProfileImport(deps: {
  profiles: BuildProfile[];
  activateProfile: (p: BuildProfile) => Promise<void>;
  showToast: (msg: string) => void;
  t: (pt: string, en: string) => string;
}): ProfileImportState {
  const { profiles, activateProfile, showToast, t } = deps;
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [preview, setPreview] = useState<ProfileImportPreview | null>(null);

  const openFilePickerAndPreview = useCallback(async () => {
    const file = await api.pickFile(
      t("Importar configuração de build (.json)", "Import build configuration (.json)"),
      [{ name: "Build Config JSON", extensions: ["json"] }]
    );
    if (!file) return;
    setLoading(true);
    try {
      const raw = await api.readTextFile(file);
      const analyzed = await api.previewProfileImport(raw);
      setPreview(analyzed);
      setOpen(true);
    } catch (e) {
      showToast(t(`Não consegui ler o arquivo: ${String(e)}`, `Could not read the file: ${String(e)}`));
    } finally {
      setLoading(false);
    }
  }, [showToast, t]);

  const dismiss = useCallback(() => {
    if (applying) return;
    setOpen(false);
    setPreview(null);
  }, [applying]);

  const apply = useCallback(
    async (commit: ProfileImportCommit) => {
      if (!preview) return;
      setApplying(true);
      try {
        const base = preview.resolvedProfile;
        const matchedExisting =
          commit.updatesExisting && preview.matchedProfileId
            ? profiles.find((p) => p.id === preview.matchedProfileId) ?? null
            : null;

        const resolvedUproject = commit.uprojectPath.trim();
        const quickInfo = await api.inspectHubProjectQuick(resolvedUproject).catch(() => null);
        const projectName = quickInfo?.displayName || preview.sourceName || base.name;
        const resolvedOutputRoot = preview.usesAutoCloudStaging
          ? ""
          : commit.outputRootDir.trim();
        const resolvedCloudTarget = {
          ...(base.outputConfig.cloudTarget ?? {
            mode: "manual" as const,
            accountId: "",
            driveId: "",
            driveName: "",
            isSharedDrive: false,
            folderId: "",
            folderName: "",
            folderPathLabel: "",
            deleteLocalAfterUpload: false,
            shareAnyoneWithLink: true,
          }),
          ...(commit.cloudAccountId.trim() ? { accountId: commit.cloudAccountId.trim() } : {}),
        };

        const targetProfile: BuildProfile = matchedExisting
          ? {
              ...matchedExisting,
              name: projectName,
              uprojectPath: resolvedUproject || matchedExisting.uprojectPath,
              gitConfig: {
                ...base.gitConfig,
                worktreePath: matchedExisting.gitConfig.worktreePath,
                keepBuildCopy: matchedExisting.gitConfig.keepBuildCopy,
              },
              versionConfig: {
                ...base.versionConfig,
                versionLedger: newestLedger(
                  base.versionConfig.versionLedger,
                  matchedExisting.versionConfig.versionLedger
                ),
              },
              unrealConfig: {
                ...base.unrealConfig,
                signPakKeyFile: matchedExisting.unrealConfig.signPakKeyFile,
                packageEncryptionKeyFile: matchedExisting.unrealConfig.packageEncryptionKeyFile,
              },
              outputConfig: {
                ...base.outputConfig,
                outputRootDir: resolvedOutputRoot,
                zipOutputDir: preview.usesAutoCloudStaging
                  ? ""
                  : matchedExisting.outputConfig.zipOutputDir,
                cloudTarget: resolvedCloudTarget,
              },
              steamConfig: {
                ...base.steamConfig,
                steamSdkPathOverride: matchedExisting.steamConfig.steamSdkPathOverride,
              },
              automation: base.automation,
              notificationConfig: base.notificationConfig,
            }
          : {
              ...base,
              id: "",
              name: projectName,
              uprojectPath: resolvedUproject,
              outputConfig: {
                ...base.outputConfig,
                outputRootDir: resolvedOutputRoot,
                cloudTarget: resolvedCloudTarget,
              },
            };

        const saved = await api.saveProfile(targetProfile);

        const webhookEntries = Object.entries(commit.webhookUrls).filter(
          ([, url]) => url.trim().length > 0
        );
        for (const [targetId, url] of webhookEntries) {
          await api.setWebhookUrl(saved.id, targetId, url.trim());
        }

        await activateProfile(saved);

        setOpen(false);
        setPreview(null);
        showToast(
          matchedExisting
            ? t(`${saved.name} atualizado.`, `${saved.name} updated.`)
            : t(`${saved.name} adicionado ao Hub.`, `${saved.name} added to the Hub.`)
        );
      } catch (e) {
        showToast(
          t(`Erro importando: ${String(e)}`, `Error importing: ${String(e)}`)
        );
      } finally {
        setApplying(false);
      }
    },
    [activateProfile, preview, profiles, showToast, t]
  );

  return {
    open,
    loading,
    applying,
    preview,
    openFilePickerAndPreview,
    dismiss,
    apply,
  };
}
