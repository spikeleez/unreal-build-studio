import { useTauriEvent } from "../../hooks/useTauriEvent";
import type { VersionConflictEvent } from "../../types/versions";
import type { Translate } from "../types";

/** Warns when a build made offline ended up with the version of someone else's. */
export function useVersionConflicts(showToast: (message: string) => void, t: Translate): void {
  useTauriEvent<VersionConflictEvent>("version-conflict", ({ profileName, version, build }) => {
    const author = build.author.trim() || t("outra pessoa", "someone else");
    showToast(
      t(
        `${profileName}: ${author} também gerou a versão ${version}. Combinem qual das duas vale.`,
        `${profileName}: ${author} also built version ${version}. Agree on which one counts.`
      )
    );
  });
}
