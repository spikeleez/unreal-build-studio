import React, { useEffect, useState } from "react";
import { KeyRound, Loader2, Smartphone } from "lucide-react";
import { useI18n } from "../../i18n";
import type { SteamGuardPromptEvent } from "../../types/models";
import { ForgeButton, ForgeTextField } from "../ForgeUI";

export interface SteamGuardPromptProps {
  prompt: SteamGuardPromptEvent;
  onSubmitCode: (code: string) => Promise<void>;
}

/** What Steam asks to approve a new sign-in: a tap on the phone or a code. */
export const SteamGuardPrompt: React.FC<SteamGuardPromptProps> = ({ prompt, onSubmitCode }) => {
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);

  // Steam sends a new prompt when it refuses the code.
  useEffect(() => {
    setCode("");
    setChecking(false);
  }, [prompt]);

  const byPhone = prompt.promptType === "mobile_confirm";
  const byPassword = prompt.promptType === "password";
  const title = byPhone
    ? t("Aprove o login no app da Steam", "Approve the sign-in in the Steam app")
    : byPassword
    ? t("Digite a senha da conta Steam", "Enter the Steam account password")
    : t("Digite o código do Steam Guard", "Enter the Steam Guard code");
  const hint = byPhone
    ? t(
        "Não chegou aviso no celular? Abra o Steam Guard no app.",
        "No alert on your phone? Open Steam Guard in the app."
      )
    : byPassword
    ? null
    : t(
        "Ele está no app da Steam ou no e-mail da conta.",
        "It is in the Steam app or in the account's email."
      );

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const answer = code.trim();
    if (!answer || checking) return;
    setChecking(true);
    try {
      await onSubmitCode(answer);
    } catch {
      setChecking(false);
    }
  };

  return (
    <div
      role="alert"
      className="w-full rounded-[12px] border border-[var(--yellow)]/30 bg-[var(--tint-yellow)] px-[14px] py-[12px] flex flex-wrap items-center gap-x-[14px] gap-y-[10px]"
    >
      <span className="text-[var(--yellow)] shrink-0">
        {byPhone ? (
          <Smartphone className="w-[20px] h-[20px]" />
        ) : (
          <KeyRound className="w-[20px] h-[20px]" />
        )}
      </span>
      <div className="flex-1 min-w-[200px] flex flex-col gap-[3px]">
        <span className="text-[13px] leading-[17px] font-semibold text-[var(--label-primary)]">
          {title}
        </span>
        {hint && (
          <span className="text-[12px] leading-[15px] text-[var(--label-secondary)]">{hint}</span>
        )}
      </div>
      {byPhone ? (
        <span className="inline-flex items-center gap-[7px] text-[12px] text-[var(--label-secondary)] shrink-0">
          <Loader2 className="w-[14px] h-[14px] animate-spin" />
          {t("Aguardando", "Waiting")}
        </span>
      ) : (
        <form onSubmit={handleSubmit} className="flex items-center gap-[8px] shrink-0">
          <div className={byPassword ? "w-[180px]" : "w-[110px]"}>
            <ForgeTextField
              autoFocus
              type={byPassword ? "password" : "text"}
              autoComplete="off"
              spellCheck={false}
              aria-label={title}
              value={code}
              maxLength={byPassword ? undefined : 8}
              onChange={(e) => setCode(byPassword ? e.target.value : e.target.value.toUpperCase())}
            />
          </div>
          <ForgeButton type="submit" variant="primary" disabled={!code.trim() || checking}>
            {checking && <Loader2 className="w-[14px] h-[14px] animate-spin" />}
            {t("Enviar", "Send")}
          </ForgeButton>
        </form>
      )}
    </div>
  );
};
