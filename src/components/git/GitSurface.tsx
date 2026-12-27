import React from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink, Loader2 } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useBuildCopy } from "../../app/hooks/useBuildCopy";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useI18n } from "../../i18n";
import { resolveGitTarget, resolveProjectBranch } from "../../utils/gitTarget";
import { ForgeButton } from "../ForgeUI";
import { SurfaceBody, SurfaceRow, SurfaceRows, SurfaceSection } from "../surface/ForgeSurface";
import { BuildCopySection } from "./BuildCopySection";
import { GitAdvancedOptions } from "./GitAdvancedOptions";

/** Repository of the project. The branch of the build and the pull are chosen in the card. */
export const GitSurface: React.FC<SurfaceProps<"git">> = () => {
  const { t } = useI18n();
  const {
    busyGitRoot,
    changeProfile,
    gitStatus,
    globalSecrets,
    hubProjects,
    openSurface,
    profile,
    saveSpecificProfile,
    showToast,
    syncSubmodules,
  } = useWorkspace();
  const buildCopy = useBuildCopy(profile.id);
  const project = hubProjects.find((candidate) => candidate.profile.id === profile.id) ?? null;

  if (!project?.gitRoot) {
    return (
      <SurfaceBody>
        <SurfaceRows>
          <SurfaceRow
            label={t("Sem repositório Git", "No Git repository")}
            hint={t(
              "A pasta do projeto não está em um repositório. A build usa os arquivos como estão.",
              "The project folder is not in a repository. The build uses the files as they are."
            )}
          />
        </SurfaceRows>
      </SurfaceBody>
    );
  }

  const heads = { openBranch: project.checkedOutBranch, defaultBranch: project.defaultBranch };
  const isBusy = busyGitRoot === project.gitRoot;
  const githubRepo = gitStatus?.githubOwnerRepo;

  const changeCopyFolder = async (worktreePath: string) => {
    try {
      await saveSpecificProfile({
        ...profile,
        gitConfig: { ...profile.gitConfig, worktreePath },
      });
      await buildCopy.refresh();
    } catch (e) {
      showToast(String(e));
    }
  };

  return (
    <SurfaceBody>
      <SurfaceSection>
        <SurfaceRows>
          <SurfaceRow
            label={githubRepo || gitStatus?.remoteUrl || t("Repositório local", "Local repository")}
            hint={project.gitRoot}
          >
            {githubRepo && (
              <ForgeButton
                size="sm"
                onClick={() => void openUrl(`https://github.com/${githubRepo}`)}
              >
                GitHub
                <ExternalLink className="w-[13px] h-[13px]" />
              </ForgeButton>
            )}
          </SurfaceRow>
          <SurfaceRow
            label={t("Acesso ao GitHub", "GitHub access")}
            hint={
              globalSecrets.hasGithubPat
                ? t("Usa o token salvo neste PC.", "Uses the token saved on this PC.")
                : t(
                    "Usa o login do Git deste PC. Um token só é preciso se o pull for recusado.",
                    "Uses the Git login of this PC. A token is only needed if the pull is refused."
                  )
            }
          >
            <ForgeButton
              size="sm"
              onClick={() =>
                openSurface("settings", { params: { section: "accounts" }, returnTo: "git" })
              }
            >
              {globalSecrets.hasGithubPat ? t("Trocar token", "Change token") : t("Usar token", "Use a token")}
            </ForgeButton>
          </SurfaceRow>
          {gitStatus?.hasSubmodules && (
            <SurfaceRow
              label={t("Submódulos", "Submodules")}
              hint={t(
                "Coloca os submódulos da sua pasta na versão que a branch pede.",
                "Puts the submodules of your folder on the version the branch asks for."
              )}
            >
              <ForgeButton
                size="sm"
                disabled={isBusy || project.isRunning}
                onClick={() => void syncSubmodules(project)}
              >
                {isBusy && <Loader2 className="w-[13px] h-[13px] animate-spin" />}
                {t("Sincronizar", "Sync")}
              </ForgeButton>
            </SurfaceRow>
          )}
        </SurfaceRows>
      </SurfaceSection>

      <BuildCopySection buildCopy={buildCopy} isRunning={project.isRunning} onError={showToast} />

      <GitAdvancedOptions
        profile={profile}
        repoRoot={project.gitRoot}
        target={resolveGitTarget(profile.gitConfig, heads)}
        branch={resolveProjectBranch(profile.gitConfig, heads)}
        onChange={changeProfile}
        onChangeCopyFolder={(path) => void changeCopyFolder(path)}
      />
    </SurfaceBody>
  );
};
