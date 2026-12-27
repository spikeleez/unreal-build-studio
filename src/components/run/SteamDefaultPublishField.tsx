import React, { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { ForgeButton, ForgeTextField } from "../ForgeUI";

const PUBLISHER_KEY_GUIDE_URL = "https://partner.steamgames.com/doc/webapi_overview/auth";

const LINK_CLASS =
  "rounded-[5px] font-semibold text-[var(--profile-ink)] hover:underline underline-offset-[3px] cursor-pointer";

/**
 * Steam never lets an upload go live on default. With a publisher key the app publishes it right after
 * the upload; without one the build waits for a click on the Steamworks site.
 */
export const SteamDefaultPublishField: React.FC<{ appId: string }> = ({ appId }) => {
  const { t } = useI18n();
  const { globalSecrets, setGlobalSecrets, showToast } = useWorkspace();
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (next: string) => {
    setSaving(true);
    setError(null);
    try {
      setGlobalSecrets(await api.setSteamPublisherKey(next, appId));
      setKey("");
      setEditing(false);
      showToast(
        next
          ? t("Chave confirmada pela Steam e guardada.", "Key confirmed by Steam and saved.")
          : t("Chave removida.", "Key removed.")
      );
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  if (globalSecrets.hasSteamPublisherKey) {
    return (
      <p className="m-0 text-[11.5px] leading-[16px] text-[var(--label-secondary)]">
        {t(
          "Entra na default logo depois do envio. Se o jogo já foi lançado, a Steam pede para confirmar no celular.",
          "Goes live on default right after the upload. If the game is released, Steam asks you to confirm on your phone."
        )}{" "}
        <button type="button" disabled={saving} onClick={() => void save("")} className={LINK_CLASS}>
          {t("Remover chave", "Remove key")}
        </button>
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-[8px]">
      <p className="m-0 text-[11.5px] leading-[16px] text-[var(--label-secondary)]">
        {t(
          "A Steam não publica na default pelo envio. Sem a chave de publicação, a build sobe e você publica no site.",
          "Steam does not publish on default through the upload. Without the publisher key, the build is uploaded and you publish it on the site."
        )}{" "}
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className={LINK_CLASS}>
            {t("Adicionar chave", "Add key")}
          </button>
        )}
      </p>
      {editing && (
        <form
          className="flex flex-col gap-[6px]"
          onSubmit={(e) => {
            e.preventDefault();
            if (key.trim()) void save(key.trim());
          }}
        >
          <div className="flex items-center gap-[8px]">
            <ForgeTextField
              autoFocus
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              aria-label={t("Chave de publicação", "Publisher key")}
              placeholder={t("Chave de publicação", "Publisher key")}
            />
            <ForgeButton type="submit" size="sm" disabled={saving || !key.trim()}>
              {saving ? t("Conferindo", "Checking") : t("Guardar", "Save")}
            </ForgeButton>
          </div>
          <span className="text-[11.5px] leading-[16px] text-[var(--label-secondary)]">
            {error ? (
              <span className="text-[var(--red)]">{error}</span>
            ) : (
              <button
                type="button"
                onClick={() => void openUrl(PUBLISHER_KEY_GUIDE_URL)}
                className={LINK_CLASS}
              >
                {t("Como criar a chave", "How to create the key")}
              </button>
            )}
          </span>
        </form>
      )}
    </div>
  );
};
