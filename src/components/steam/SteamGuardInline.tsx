import React, { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { ForgeButton, ForgeTextField } from "../ForgeUI";
import type { ProjectSlotProps } from "../hub/hubProject";

/** Asks for the Steam Guard code where the build is already being followed. */
export const SteamGuardInline: React.FC<ProjectSlotProps> = () => {
  const { t } = useI18n();
  const { steamGuardPrompt, clearSteamGuardPrompt, showToast } = useWorkspace();
  const [code, setCode] = useState("");
  if (!steamGuardPrompt) return null;

  const needsCode = steamGuardPrompt.promptType !== "mobile_confirm";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    try {
      await api.sendSteamGuardInput(code.trim());
      setCode("");
      clearSteamGuardPrompt();
    } catch (err) {
      showToast(String(err));
    }
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="rounded-[11px] border border-[var(--yellow)]/30 bg-[var(--tint-yellow)] px-[12px] py-[10px] flex flex-wrap items-center gap-[10px]"
    >
      <ShieldCheck className="w-[16px] h-[16px] shrink-0 text-[var(--yellow)]" />
      <span className="min-w-[140px] flex-1 text-[12.5px] leading-[16px] text-[var(--label-primary)]">
        {needsCode
          ? t("Digite o código do Steam Guard", "Enter the Steam Guard code")
          : t("Confirme o login no app da Steam", "Confirm the sign-in in the Steam app")}
      </span>
      {needsCode && (
        <div className="flex items-center gap-[8px]">
          <ForgeTextField
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={16}
            aria-label={t("Código do Steam Guard", "Steam Guard code")}
            className="!w-[120px]"
          />
          <ForgeButton type="submit" variant="primary" disabled={!code.trim()}>
            {t("Enviar", "Submit")}
          </ForgeButton>
        </div>
      )}
    </form>
  );
};
