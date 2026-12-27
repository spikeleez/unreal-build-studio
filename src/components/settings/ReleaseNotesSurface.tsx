import React, { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useI18n } from "../../i18n";
import type { ReleasePatchNotes } from "../../types/models";
import { formatDateShortDay } from "../../utils/format";
import { splitReleaseNotes } from "../../utils/releaseNotes";
import { ForgeMarkdown } from "../ForgeMarkdown";
import { ForgeButton } from "../ForgeUI";
import { SurfaceBody, SurfaceSection } from "../surface/ForgeSurface";
import { useReleasesUrl } from "./useReleasesUrl";

const versionTag = (version: string): string => `v${version.trim().replace(/^v/i, "")}`;

interface LoadedNotes {
  release: ReleasePatchNotes | null;
  hotfixes: ReleasePatchNotes[];
}

function useReleaseNotes(appVersion: string): LoadedNotes | null {
  const [notes, setNotes] = useState<LoadedNotes | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      api.getReleasePatchNotes(appVersion).catch(() => null),
      api.listHotfixPatchNotes(appVersion).catch(() => []),
    ]).then(([release, hotfixes]) => {
      if (!cancelled) setNotes({ release, hotfixes });
    });
    return () => {
      cancelled = true;
    };
  }, [appVersion]);

  return notes;
}

/** What changed in the installed version, with the fixes published for it. */
export const ReleaseNotesSurface: React.FC<SurfaceProps<"release_notes">> = () => {
  const { t, lang } = useI18n();
  const { currentAppVersion } = useWorkspace();
  const releasesUrl = useReleasesUrl();
  const notes = useReleaseNotes(currentAppVersion);
  const release = notes?.release ?? null;
  const content = release ? splitReleaseNotes(release) : null;
  const shownTag = release ? versionTag(release.version) : "";
  const hotfixes = (notes?.hotfixes ?? []).filter((fix) => versionTag(fix.version) !== shownTag);

  return (
    <SurfaceBody>
      {notes === null ? (
        <div className="flex flex-col gap-[10px] py-[8px]" aria-hidden="true">
          {["48%", "88%", "76%", "64%"].map((width) => (
            <div
              key={width}
              style={{ width }}
              className="h-[13px] rounded-[7px] bg-[var(--fill-primary)] animate-pulse"
            />
          ))}
        </div>
      ) : (
        <SurfaceSection
          title={content?.title || t(`Versão ${currentAppVersion}`, `Version ${currentAppVersion}`)}
          hint={[
            currentAppVersion,
            release?.publishedAt && formatDateShortDay(release.publishedAt, lang),
          ]
            .filter(Boolean)
            .join(" · ")}
          action={
            <ForgeButton
              size="sm"
              variant="ghost"
              onClick={() => void openUrl(`${releasesUrl}/tag/${versionTag(currentAppVersion)}`)}
            >
              GitHub
              <ExternalLink className="w-[13px] h-[13px]" />
            </ForgeButton>
          }
        >
          {content ? (
            <ForgeMarkdown markdown={content.body} />
          ) : (
            <p className="m-0 text-[13px] leading-[19px] text-[var(--label-secondary)]">
              {t(
                "As notas desta versão não puderam ser carregadas.",
                "The notes of this version could not be loaded."
              )}
            </p>
          )}
        </SurfaceSection>
      )}
      {hotfixes.length > 0 && (
        <SurfaceSection title={t("Correções", "Fixes")}>
          {hotfixes.map((hotfix) => (
            <div
              key={hotfix.version}
              className="rounded-[13px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[14px]"
            >
              <ForgeMarkdown markdown={hotfix.markdown} />
            </div>
          ))}
        </SurfaceSection>
      )}
    </SurfaceBody>
  );
};
