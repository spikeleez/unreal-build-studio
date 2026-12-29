import React from "react";
import { api } from "../../api/tauri";
import { useRecentCommits } from "../../app/hooks/useRecentCommits";
import { useI18n } from "../../i18n";
import type { BuildProfile, GitProfileConfig } from "../../types/models";
import { formatRelativePtBr, formatVersionString } from "../../utils/format";
import {
  followsOpenBranch,
  withOpenBranch,
  withTargetBranch,
  withTargetCommit,
  type GitTarget,
} from "../../utils/gitTarget";
import { ForgeSelect, ForgeSwitch } from "../ForgeUI";
import { DraftTextField } from "../DraftTextField";
import { SurfaceAdvanced, SurfaceRow, SurfaceRows } from "../surface/ForgeSurface";

const LATEST_COMMIT = "";
const DEFAULT_TAG_PATTERN = "v{version}-b{build}";

export interface GitAdvancedOptionsProps {
  profile: BuildProfile;
  repoRoot: string;
  target: GitTarget;
  /** Branch whose commits can be pinned. */
  branch: string;
  onChange: (profile: BuildProfile) => void;
  /** Saves at once, since the backend reads the folder from disk. */
  onChangeCopyFolder: (path: string) => void;
}

export const GitAdvancedOptions: React.FC<GitAdvancedOptionsProps> = ({
  profile,
  repoRoot,
  target,
  branch,
  onChange,
  onChangeCopyFolder,
}) => {
  const { t, lang } = useI18n();
  const config = profile.gitConfig;
  const commits = useRecentCommits(repoRoot, branch);
  const pinned = target.isCommit ? config.targetCommit ?? LATEST_COMMIT : LATEST_COMMIT;
  const isPinnedListed = commits.some((commit) => commit.hash === pinned);

  const patchConfig = (partial: Partial<GitProfileConfig>) =>
    onChange({ ...profile, gitConfig: { ...config, ...partial } });

  const chooseFolder = async () => {
    const folder = await api.pickFolder(
      t("Pasta da cópia para builds", "Folder of the copy for builds"),
      config.worktreePath
    );
    if (folder) onChangeCopyFolder(folder);
  };

  const pattern = config.tagPattern || DEFAULT_TAG_PATTERN;
  const tagExample = pattern
    .replace("{version}", formatVersionString(profile))
    .replace("{build}", String(profile.versionConfig.buildNumber))
    .replace("{branch}", branch.replace(/[^\w.-]+/g, "-"));

  return (
    <SurfaceAdvanced id="git">
      <SurfaceRows>
        <SurfaceRow
          label={t("Acompanhar a branch aberta", "Follow the open branch")}
          hint={t(
            "A build muda junto quando você troca de branch na sua pasta.",
            "The build changes along when you switch branches in your folder."
          )}
        >
          <ForgeSwitch
            ariaLabel={t("Acompanhar a branch aberta", "Follow the open branch")}
            showStateText={false}
            checked={followsOpenBranch(config)}
            onChange={(follow) =>
              onChange(follow ? withOpenBranch(profile) : withTargetBranch(profile, branch))
            }
          />
        </SurfaceRow>
        <SurfaceRow
          label={t("Fixar em um commit", "Pin to a commit")}
          hint={t(`Commits de ${branch}.`, `Commits of ${branch}.`)}
          stacked
        >
          <ForgeSelect
            aria-label={t("Commit da build", "Build commit")}
            value={pinned}
            onChange={(e) =>
              onChange(
                e.target.value === LATEST_COMMIT
                  ? withTargetBranch(profile, branch)
                  : withTargetCommit(profile, branch, e.target.value)
              )
            }
          >
            <option value={LATEST_COMMIT}>{t("O mais recente", "The latest")}</option>
            {pinned !== LATEST_COMMIT && !isPinnedListed && (
              <option value={pinned}>{target.name}</option>
            )}
            {commits.map((commit) => (
              <option key={commit.hash} value={commit.hash}>
                {`${commit.shortHash} · ${commit.subject} · ${commit.authorName}, ${formatRelativePtBr(commit.dateIso, lang)}`}
              </option>
            ))}
          </ForgeSelect>
        </SurfaceRow>
      </SurfaceRows>

      <SurfaceRows>
        <SurfaceRow
          label={t("Usar sempre a cópia", "Always use the copy")}
          hint={t(
            "Até a branch aberta é gerada na cópia. O que não foi commitado fica de fora.",
            "Even the open branch is built in the copy. What is not committed stays out."
          )}
        >
          <ForgeSwitch
            ariaLabel={t("Usar sempre a cópia", "Always use the copy")}
            showStateText={false}
            checked={config.syncMode === "isolated_worktree"}
            onChange={(always) =>
              patchConfig({ syncMode: always ? "isolated_worktree" : "direct_safe" })
            }
          />
        </SurfaceRow>
        <SurfaceRow
          label={t("Manter a cópia entre builds", "Keep the copy between builds")}
          hint={t(
            "A build seguinte compila só o C++ que mudou, mas a cópia continua ocupando espaço no disco.",
            "The next build compiles only the C++ that changed, but the copy keeps taking disk space."
          )}
        >
          <ForgeSwitch
            ariaLabel={t("Manter a cópia entre builds", "Keep the copy between builds")}
            showStateText={false}
            checked={Boolean(config.keepBuildCopy)}
            onChange={(keepBuildCopy) => patchConfig({ keepBuildCopy })}
          />
        </SurfaceRow>
        <SurfaceRow label={t("Pasta da cópia", "Folder of the copy")} stacked>
          <DraftTextField
            aria-label={t("Pasta da cópia", "Folder of the copy")}
            spellCheck={false}
            value={config.worktreePath}
            placeholder={t("Escolhida pelo app", "Chosen by the app")}
            actionLabel={t("Procurar", "Browse")}
            onAction={() => void chooseFolder()}
            onCommit={(path) => onChangeCopyFolder(path.trim())}
          />
        </SurfaceRow>
        <SurfaceRow
          label={t("Baixar arquivos LFS", "Download LFS files")}
          hint={t(
            "Roda git lfs pull depois do pull na sua pasta. Use se os assets chegam como ponteiros.",
            "Runs git lfs pull after the pull in your folder. Use it when assets arrive as pointers."
          )}
        >
          <ForgeSwitch
            ariaLabel={t("Baixar arquivos LFS", "Download LFS files")}
            showStateText={false}
            checked={Boolean(config.lfsPull)}
            onChange={(lfsPull) => patchConfig({ lfsPull })}
          />
        </SurfaceRow>
      </SurfaceRows>

      <SurfaceRows>
        <SurfaceRow
          label={t("Criar tag quando a build der certo", "Create a tag when the build succeeds")}
          hint={config.tagOnSuccess ? tagExample : undefined}
        >
          <ForgeSwitch
            ariaLabel={t("Criar tag quando a build der certo", "Create a tag when the build succeeds")}
            showStateText={false}
            checked={Boolean(config.tagOnSuccess)}
            onChange={(tagOnSuccess) => patchConfig({ tagOnSuccess })}
          />
        </SurfaceRow>
        {config.tagOnSuccess && (
          <>
            <SurfaceRow label={t("Nome da tag", "Tag name")} hint="{version} {build} {branch}">
              <div className="w-[220px] max-w-full">
                <DraftTextField
                  aria-label={t("Nome da tag", "Tag name")}
                  spellCheck={false}
                  value={pattern}
                  placeholder={DEFAULT_TAG_PATTERN}
                  onCommit={(tagPattern) => patchConfig({ tagPattern: tagPattern.trim() })}
                />
              </div>
            </SurfaceRow>
            <SurfaceRow label={t("Enviar a tag para o remoto", "Push the tag to the remote")}>
              <ForgeSwitch
                ariaLabel={t("Enviar a tag para o remoto", "Push the tag to the remote")}
                showStateText={false}
                checked={Boolean(config.pushTag)}
                onChange={(pushTag) => patchConfig({ pushTag })}
              />
            </SurfaceRow>
          </>
        )}
      </SurfaceRows>
    </SurfaceAdvanced>
  );
};
