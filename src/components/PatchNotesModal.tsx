import React, { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink } from "lucide-react";
import { api } from "../api/tauri";
import { useI18n } from "../i18n";
import type { ReleasePatchNotes } from "../types/models";
import { formatDateShortDay } from "../utils/format";
import { ForgeMarkdown } from "./ForgeMarkdown";
import { ForgeButton, ForgeModal } from "./ForgeUI";

const FALLBACK_REPO_URL = "https://github.com/spikeleez/unreal-build-studio";

const normalizeVersionTag = (version: string) => `v${version.trim().replace(/^v/i, "")}`;

const HotfixHistory: React.FC<{
  hotfixes: ReleasePatchNotes[];
  lineLabel: string;
}> = ({ hotfixes, lineLabel }) => {
  const { t } = useI18n();
  if (hotfixes.length === 0) return null;

  return (
    <div className="flex flex-col gap-[12px] mt-[22px] pt-[18px] border-t border-[var(--divider)]">
      <h3 className="m-0 text-[13px] leading-[17px] font-semibold text-[var(--label-primary)]">
        {t(`Correções da ${lineLabel}`, `Fixes for ${lineLabel}`)}
      </h3>
      {hotfixes.map((hotfix) => (
        <div
          key={hotfix.version}
          className="rounded-[10px] border border-[var(--divider)] p-[16px]"
        >
          <ForgeMarkdown markdown={hotfix.markdown} />
        </div>
      ))}
    </div>
  );
};

export const PatchNotesModal: React.FC<{
  open: boolean;
  appVersion: string;
  repoUrl?: string;
  onDismiss: () => void;
}> = ({ open, appVersion, repoUrl, onDismiss }) => {
  const { t, lang } = useI18n();
  const [loading, setLoading] = useState(false);
  const [notes, setNotes] = useState<ReleasePatchNotes | null>(null);
  const [hotfixes, setHotfixes] = useState<ReleasePatchNotes[]>([]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    api
      .listHotfixPatchNotes(appVersion)
      .then((res) => {
        if (!cancelled) setHotfixes(res);
      })
      .catch(() => {
        if (!cancelled) setHotfixes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, appVersion]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    api
      .getReleasePatchNotes(appVersion)
      .then((res) => {
        if (!cancelled) setNotes(res);
      })
      .catch(() => {
        if (!cancelled) {
          setNotes({
            version: appVersion,
            title: `Unreal Build Studio v${appVersion}`,
            publishedAt: null,
            source: "bundled",
            markdown: t(
              "As notas desta versão não puderam ser carregadas.",
              "The notes of this version could not be loaded."
            ),
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, appVersion, t]);

  const shownTag = notes ? normalizeVersionTag(notes.version) : "";
  const otherHotfixes = hotfixes.filter(
    (hotfix) => normalizeVersionTag(hotfix.version) !== shownTag
  );
  const versionLine = appVersion.replace(/^v/i, "").split(".").slice(0, 2).join(".");
  const releaseUrl = `${(repoUrl || FALLBACK_REPO_URL).replace(/\/$/, "")}/releases/tag/${normalizeVersionTag(
    appVersion
  )}`;

  return (
    <ForgeModal
      open={open}
      onClose={onDismiss}
      maxWidth="max-w-[640px]"
      footer={
        <>
          <ForgeButton variant="ghost" onClick={() => void openUrl(releaseUrl)}>
            {t("Ver no GitHub", "View on GitHub")}
            <ExternalLink className="w-[13px] h-[13px]" />
          </ForgeButton>
          <ForgeButton variant="primary" onClick={onDismiss}>
            {t("Fechar", "Close")}
          </ForgeButton>
        </>
      }
    >
      <div className="flex items-baseline justify-between gap-[12px]">
        <h2 className="m-0 min-w-0 text-[16px] leading-[22px] font-semibold text-[var(--label-primary)]">
          {notes?.title || t(`Novidades da versão ${appVersion}`, `What's new in ${appVersion}`)}
        </h2>
        {notes?.publishedAt && (
          <span className="shrink-0 text-[12px] leading-[16px] text-[var(--label-secondary)]">
            {formatDateShortDay(notes.publishedAt, lang)}
          </span>
        )}
      </div>
      {loading ? (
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
        <div>
          <ForgeMarkdown markdown={notes?.markdown || ""} />
          <HotfixHistory hotfixes={otherHotfixes} lineLabel={`v${versionLine}`} />
        </div>
      )}
    </ForgeModal>
  );
};
