import { useEffect } from "react";
import { api } from "../../api/tauri";
import { useLatestRef } from "../../hooks/useLatestRef";
import type { AppLanguage } from "../../types/models";
import { formatBytes } from "../../utils/format";
import { baseName } from "../../utils/paths";
import { countOf } from "../../utils/plural";
import type { Translate } from "../types";

const KNOWN_KEPT_KEY = "ubs:kept-build-copies";

function readKnownKept(): string[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(KNOWN_KEPT_KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter((path) => typeof path === "string") : [];
  } catch {
    return [];
  }
}

export interface LeftoverCopiesDeps {
  enabled: boolean;
  language: AppLanguage;
  showToast: (message: string) => void;
  t: Translate;
}

/** Once per launch, deletes the build copies older versions kept and tells about the ones that stay. */
export function useLeftoverCopies(deps: LeftoverCopiesDeps): void {
  const { enabled } = deps;
  const depsRef = useLatestRef(deps);

  useEffect(() => {
    if (!enabled) return;
    void api
      .gitClearLeftoverCopies()
      .then(({ removed, freedBytes, keptPaths }) => {
        const { language, showToast, t } = depsRef.current;
        const known = readKnownKept();
        const newlyKept = keptPaths.filter((path) => !known.includes(path));
        window.localStorage.setItem(KNOWN_KEPT_KEY, JSON.stringify(keptPaths));

        const messages: string[] = [];
        if (removed > 0) {
          const copies = countOf(
            removed,
            t("cópia antiga de projeto apagada", "old project copy deleted"),
            t("cópias antigas de projeto apagadas", "old project copies deleted")
          );
          const freed = formatBytes(freedBytes, language);
          messages.push(t(`${copies}, ${freed} liberados.`, `${copies}, ${freed} freed.`));
        }
        if (newlyKept.length > 0) {
          const names = newlyKept.map(baseName).join(", ");
          messages.push(
            t(
              `Mantida: ${names}, que pode ter alterações suas.`,
              `Kept: ${names}, which may have changes of yours.`
            )
          );
        }
        if (messages.length > 0) showToast(messages.join(" "));
      })
      .catch(() => undefined);
  }, [depsRef, enabled]);
}
