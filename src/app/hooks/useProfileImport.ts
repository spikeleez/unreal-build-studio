import { useCallback, useState } from "react";
import { api } from "../../api/tauri";
import type {
  BuildHistoryEntry,
  BuildProfile,
  GlobalSecretsStatus,
  ProfileImportPreview,
} from "../../types/models";
import { mergeImportedVersionConfig } from "../../utils/smartVersioning";

export interface ProfileImportCommitPayload {
  applyMode: "update_existing" | "create_new";
  profileName: string;
  uprojectPath: string;
  outputRootDir: string;
  cloudAccountId: string;
  steamUsername: string;
  steamPassword: string;
  githubPat: string;
  webhookUrls: Record<string, string>;
}

export interface ProfileImportState {
  open: boolean;
  loading: boolean;
  applying: boolean;
  preview: ProfileImportPreview | null;
  openFilePickerAndPreview: () => Promise<void>;
  dismiss: () => void;
  apply: (payload: ProfileImportCommitPayload) => Promise<void>;
}

export function useProfileImport(deps: {
  profiles: BuildProfile[];
  history: BuildHistoryEntry[];
  activateProfile: (p: BuildProfile, nextList: BuildProfile[]) => Promise<void>;
  setGlobalSecrets: (status: GlobalSecretsStatus) => void;
  showToast: (msg: string) => void;
  t: (pt: string, en: string) => string;
}): ProfileImportState {
  const { profiles, history, activateProfile, setGlobalSecrets, showToast, t } = deps;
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
      showToast(t(`Falha lendo perfil JSON: ${String(e)}`, `Failed reading profile JSON: ${String(e)}`));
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
    async (payload: ProfileImportCommitPayload) => {
      if (!preview) return;
      setApplying(true);
      try {
        const base = preview.resolvedProfile;
        const matchedExisting =
          payload.applyMode === "update_existing" && preview.matchedProfileId
            ? profiles.find((p) => p.id === preview.matchedProfileId) ?? null
            : null;

        const cleanName = payload.profileName.trim() || preview.sourceName || base.name;
        const resolvedUproject = payload.uprojectPath.trim();
        const resolvedOutputRoot = preview.usesAutoCloudStaging
          ? ""
          : payload.outputRootDir.trim();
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
          ...(payload.cloudAccountId.trim() ? { accountId: payload.cloudAccountId.trim() } : {}),
        };

        const targetProfile: BuildProfile = matchedExisting
          ? {
              ...matchedExisting,
              name: cleanName,
              uprojectPath: resolvedUproject || matchedExisting.uprojectPath,
              gitConfig: {
                ...base.gitConfig,
                worktreePath: matchedExisting.gitConfig.worktreePath,
              },
              versionConfig: mergeImportedVersionConfig(
                matchedExisting,
                base.versionConfig,
                history
              ),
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
              name: cleanName,
              uprojectPath: resolvedUproject,
              outputConfig: {
                ...base.outputConfig,
                outputRootDir: resolvedOutputRoot,
                cloudTarget: resolvedCloudTarget,
              },
            };

        const saved = await api.saveProfile(targetProfile);

        // Save any inline DPAPI secrets entered in the wizard
        const steamUser = payload.steamUsername.trim();
        const steamPass = payload.steamPassword.trim();
        if (steamUser || steamPass) {
          await api.updateProfileSecrets(saved.id, {
            ...(steamUser ? { steamUsername: steamUser } : {}),
            ...(steamPass ? { steamPassword: steamPass } : {}),
          });
        }

        const ghPat = payload.githubPat.trim();
        if (ghPat) {
          const updatedGlobal = await api.setGithubPat(ghPat);
          setGlobalSecrets(updatedGlobal);
        }

        const webhookEntries = Object.entries(payload.webhookUrls).filter(
          ([, url]) => url.trim().length > 0
        );
        for (const [targetId, url] of webhookEntries) {
          await api.setWebhookUrl(saved.id, targetId, url.trim());
        }

        const nextList = profiles.some((p) => p.id === saved.id)
          ? profiles.map((p) => (p.id === saved.id ? saved : p))
          : [saved, ...profiles];
        await activateProfile(saved, nextList);

        setOpen(false);
        setPreview(null);
        showToast(
          matchedExisting
            ? t(
                `Perfil "${saved.name}" atualizado com sucesso!`,
                `Profile "${saved.name}" updated successfully!`
              )
            : t(
                `Perfil "${saved.name}" importado e pronto no Hub!`,
                `Profile "${saved.name}" imported and ready in Hub!`
              )
        );
      } catch (e) {
        showToast(
          t(`Falha aplicando perfil: ${String(e)}`, `Failed applying profile: ${String(e)}`)
        );
      } finally {
        setApplying(false);
      }
    },
    [activateProfile, history, preview, profiles, setGlobalSecrets, showToast, t]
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
