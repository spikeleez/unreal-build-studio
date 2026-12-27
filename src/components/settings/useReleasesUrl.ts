import { useWorkspace } from "../../app/AppControllerContext";

const FALLBACK_REPO_URL = "https://github.com/spikeleez/unreal-build-studio";

export function useReleasesUrl(): string {
  const { updateStatus, updaterSnapshot } = useWorkspace();
  const repoUrl = updaterSnapshot?.repoUrl || updateStatus?.repoUrl || FALLBACK_REPO_URL;
  return `${repoUrl.replace(/\/$/, "")}/releases`;
}
