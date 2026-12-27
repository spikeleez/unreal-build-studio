import type { ReleasePatchNotes } from "../types/models";

const VERSION_HEADING = /^\s*#{1,2}\s+\[v?\d[^\]]*\]\s*(?:[—–-]\s*)?(.*)(?:\r?\n|$)/;

export interface ReleaseNotesContent {
  title: string;
  body: string;
}

/** Notes open with a `## [vX.Y.Z] — Title` heading, which becomes the title instead of repeating it. */
export function splitReleaseNotes(release: ReleasePatchNotes): ReleaseNotesContent {
  const heading = VERSION_HEADING.exec(release.markdown);
  if (!heading) return { title: release.title, body: release.markdown };
  return {
    title: heading[1].trim() || release.title,
    body: release.markdown.slice(heading[0].length).trimStart(),
  };
}
