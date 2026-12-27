import React, { useState } from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { ForgeButton, ForgeTextField } from "../ForgeUI";
import { SurfaceRow } from "../surface/ForgeSurface";

export const GithubTokenRow: React.FC = () => {
  const { t } = useI18n();
  const { globalSecrets, setGlobalSecrets, showToast } = useWorkspace();
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async (value: string) => {
    setBusy(true);
    try {
      setGlobalSecrets(await api.setGithubPat(value));
      setToken("");
      showToast(
        value
          ? t("Token do GitHub salvo.", "GitHub token saved.")
          : t("Token do GitHub removido.", "GitHub token removed.")
      );
    } catch (e) {
      showToast(String(e));
    } finally {
      setBusy(false);
    }
  };

  if (globalSecrets.hasGithubPat) {
    return (
      <SurfaceRow
        label={t("Token do GitHub", "GitHub token")}
        hint={t("Salvo e criptografado neste PC.", "Saved and encrypted on this PC.")}
      >
        <ForgeButton size="sm" disabled={busy} onClick={() => void save("")}>
          {t("Remover", "Remove")}
        </ForgeButton>
      </SurfaceRow>
    );
  }

  return (
    <SurfaceRow
      label={t("Token do GitHub", "GitHub token")}
      hint={t(
        "Só para repositórios privados que o Git deste PC ainda não acessa.",
        "Only for private repositories that Git on this PC cannot reach yet."
      )}
      stacked
    >
      <ForgeTextField
        type="password"
        autoComplete="off"
        aria-label={t("Token do GitHub", "GitHub token")}
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="github_pat_..."
        actionLabel={t("Salvar", "Save")}
        actionDisabled={busy || !token.trim()}
        onAction={() => void save(token.trim())}
      />
    </SurfaceRow>
  );
};
