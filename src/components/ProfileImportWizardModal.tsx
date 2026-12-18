import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Cloud,
  ExternalLink,
  FolderOpen,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { api } from "../api/tauri";
import { useI18n } from "../i18n";
import type { CloudAccount, ProfileImportPreview } from "../types/models";
import type { ProfileImportCommitPayload } from "../app/hooks/useProfileImport";
import {
  ForgeButton,
  ForgeFieldLabel,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeTextField,
} from "./ForgeUI";
import { useMotionTokens } from "./motion/MotionPreference";

export interface ProfileImportWizardModalProps {
  open: boolean;
  applying: boolean;
  preview: ProfileImportPreview | null;
  cloudAccounts: CloudAccount[];
  defaultBuildsRoot: string;
  onClose: () => void;
  onApply: (payload: ProfileImportCommitPayload) => Promise<void>;
  onOpenCloudTab: () => void;
}

export const ProfileImportWizardModal: React.FC<ProfileImportWizardModalProps> = ({
  open,
  applying,
  preview,
  cloudAccounts,
  defaultBuildsRoot,
  onClose,
  onApply,
  onOpenCloudTab,
}) => {
  const { t, lang } = useI18n();
  const motionTokens = useMotionTokens();

  const [applyMode, setApplyMode] = useState<"update_existing" | "create_new">("update_existing");
  const [profileName, setProfileName] = useState("");
  const [uprojectPath, setUprojectPath] = useState("");
  const [outputRootDir, setOutputRootDir] = useState("");
  const [cloudAccountId, setCloudAccountId] = useState("");
  const [steamUsername, setSteamUsername] = useState("");
  const [steamPassword, setSteamPassword] = useState("");
  const [githubPat, setGithubPat] = useState("");
  const [showOptionalPat, setShowOptionalPat] = useState(false);
  const [webhookUrls, setWebhookUrls] = useState<Record<string, string>>({});

  const googleAccounts = useMemo(
    () => cloudAccounts.filter((a) => a.provider === "google_drive"),
    [cloudAccounts]
  );

  useEffect(() => {
    if (!open || !preview) return;
    setApplyMode(preview.matchedProfileId ? "update_existing" : "create_new");
    setProfileName(preview.matchedProfileName || preview.sourceName);
    setUprojectPath(preview.resolvedProfile.uprojectPath || "");
    setOutputRootDir(preview.resolvedProfile.outputConfig.outputRootDir || defaultBuildsRoot || "");
    setCloudAccountId(
      preview.resolvedProfile.outputConfig.cloudTarget?.accountId ||
        (googleAccounts.length === 1 ? googleAccounts[0].id : "")
    );
    setSteamUsername("");
    setSteamPassword("");
    setGithubPat("");
    setShowOptionalPat(false);
    setWebhookUrls({});
  }, [open, preview, defaultBuildsRoot, googleAccounts]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !applying) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, applying, onClose]);

  if (typeof document === "undefined") return null;

  const autoFilledItems = (preview?.items ?? []).filter((i) => i.status === "auto_filled");
  const needsInputItems = (preview?.items ?? []).filter((i) => i.status === "needs_input");
  const securityItems = (preview?.items ?? []).filter(
    (i) => i.status === "security_omitted" || i.status === "optional_choice"
  );
  const missingWebhooks = (preview?.webhookPrompts ?? []).filter((w) => !w.alreadyConfigured);

  const showUprojectPicker = Boolean(preview && (!uprojectPath.trim() || preview.needsUprojectPath));
  const showOutputPicker = Boolean(
    preview && !preview.usesAutoCloudStaging && preview.needsOutputRootDir
  );
  const showCloudChooser = Boolean(
    preview && preview.cloudAccountState === "choose_account" && googleAccounts.length > 1
  );
  const showCloudConnectPrompt = Boolean(
    preview && preview.cloudAccountState === "connect_account" && googleAccounts.length === 0
  );
  const showSteamInline = Boolean(preview && preview.needsSteamCredentials);
  const showWebhookInline = missingWebhooks.length > 0;
  const showOptionalPatToggle = Boolean(preview && !preview.hasGithubPatLocally);

  const hasAnyInlineAction =
    showUprojectPicker ||
    showOutputPicker ||
    showCloudChooser ||
    showCloudConnectPrompt ||
    showSteamInline ||
    showWebhookInline ||
    showOptionalPatToggle;

  const handlePickUproject = async () => {
    const picked = await api.pickFile(
      t("Selecionar arquivo .uproject do projeto", "Select project .uproject file"),
      [{ name: "Unreal Project", extensions: ["uproject"] }]
    );
    if (picked) setUprojectPath(picked);
  };

  const handlePickOutputDir = async () => {
    const picked = await api.pickFolder(
      t("Selecionar pasta local para builds", "Select local builds folder"),
      outputRootDir || defaultBuildsRoot || undefined
    );
    if (picked) setOutputRootDir(picked);
  };

  const handleConfirm = () => {
    void onApply({
      applyMode,
      profileName,
      uprojectPath,
      outputRootDir,
      cloudAccountId,
      steamUsername,
      steamPassword,
      githubPat,
      webhookUrls,
    });
  };

  const content = (
    <AnimatePresence>
      {open && preview && (
        <motion.div
          key="profile-import-wizard-backdrop"
          {...motionTokens.backdrop}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-[20px]"
          style={{ backdropFilter: "blur(8px)" }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !applying) onClose();
          }}
        >
          <motion.div
            {...motionTokens.dialog}
            role="dialog"
            aria-modal="true"
            className="w-full max-w-[960px] h-[min(780px,calc(100vh-44px))] rounded-[18px] border border-[var(--profile-accent)]/35 bg-[var(--modal-surface)] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="shrink-0 bg-[var(--modal-panel)] border-b border-[var(--divider)] px-[22px] pt-[16px] pb-[14px] flex flex-col gap-[12px]">
              <div className="flex items-start justify-between gap-[12px]">
                <div className="flex items-center gap-[12px] min-w-0">
                  <span className="h-[40px] w-[40px] rounded-[11px] forge-tab-active flex items-center justify-center text-[var(--profile-ink)] shrink-0">
                    <Upload className="w-[19px] h-[19px]" />
                  </span>
                  <div className="flex flex-col gap-[2px] min-w-0">
                    <div className="flex items-center gap-[8px] flex-wrap">
                      <h2 className="text-[16px] leading-[20px] font-bold text-[var(--label-primary)] m-0 truncate">
                        {t(
                          `Revisar Importação — ${preview.sourceName}`,
                          `Review Import — ${preview.sourceName}`
                        )}
                      </h2>
                      {preview.sourceProjectFile && (
                        <ForgeStatusBadge tone="neutral">{preview.sourceProjectFile}</ForgeStatusBadge>
                      )}
                      {preview.matchedProfileId ? (
                        <ForgeStatusBadge tone="green">
                          {t("Projeto encontrado no Hub", "Matched in Hub")}
                        </ForgeStatusBadge>
                      ) : (
                        <ForgeStatusBadge tone="accent">
                          {t("Novo perfil no Hub", "New Hub profile")}
                        </ForgeStatusBadge>
                      )}
                    </div>
                    <span className="text-[12px] text-[var(--label-secondary)] truncate">
                      {preview.exportedBy
                        ? t(
                            `Exportado por ${preview.exportedBy}${
                              preview.exportedByRole ? ` (${preview.exportedByRole})` : ""
                            } · tudo o que foi possível já foi preenchido automaticamente neste PC.`,
                            `Exported by ${preview.exportedBy}${
                              preview.exportedByRole ? ` (${preview.exportedByRole})` : ""
                            } · everything possible was auto-filled for this PC.`
                          )
                        : t(
                            "Veja o que já foi preenchido automaticamente, o que foi omitido por segurança e complete o necessário aqui mesmo.",
                            "Review what was auto-filled, what was omitted for security, and fill any needed local fields right here."
                          )}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={applying}
                  onClick={onClose}
                  className="h-[32px] w-[32px] rounded-[9px] border border-[var(--divider)] bg-[var(--surface-control)] hover:bg-[var(--surface-control-hover)] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] cursor-pointer shrink-0"
                >
                  <X className="w-[16px] h-[16px]" />
                </button>
              </div>

              {/* Status Counters + Target Mode Switcher */}
              <div className="flex items-center justify-between gap-[10px] flex-wrap">
                <div className="flex items-center gap-[8px] flex-wrap">
                  <ForgeStatusBadge tone="green">
                    <CheckCircle2 className="w-[12.5px] h-[12.5px]" />
                    {t(
                      `${autoFilledItems.length} preenchido(s) automaticamente`,
                      `${autoFilledItems.length} auto-filled`
                    )}
                  </ForgeStatusBadge>
                  <ForgeStatusBadge tone={needsInputItems.length > 0 ? "yellow" : "green"}>
                    {needsInputItems.length > 0 ? (
                      <AlertTriangle className="w-[12.5px] h-[12.5px]" />
                    ) : (
                      <Sparkles className="w-[12.5px] h-[12.5px]" />
                    )}
                    {needsInputItems.length > 0
                      ? t(
                          `${needsInputItems.length} precisa(m) de atenção`,
                          `${needsInputItems.length} need(s) input`
                        )
                      : t("Zero caminhos quebrados", "Zero broken paths")}
                  </ForgeStatusBadge>
                  <ForgeStatusBadge tone="neutral">
                    <Lock className="w-[12px] h-[12px]" />
                    {t(
                      `${securityItems.length} omitido(s) por segurança`,
                      `${securityItems.length} security-omitted`
                    )}
                  </ForgeStatusBadge>
                </div>

                {preview.matchedProfileId && (
                  <div className="inline-flex items-center gap-[4px] p-[3px] rounded-[9px] border border-[var(--divider)] bg-[var(--fill-tertiary)]">
                    <button
                      type="button"
                      onClick={() => setApplyMode("update_existing")}
                      className={`h-[26px] px-[10px] rounded-[6px] text-[11.5px] font-medium cursor-pointer transition-all border ${
                        applyMode === "update_existing"
                          ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                          : "border-transparent text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                      }`}
                    >
                      {t(
                        `Atualizar "${preview.matchedProfileName}"`,
                        `Update "${preview.matchedProfileName}"`
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setApplyMode("create_new")}
                      className={`h-[26px] px-[10px] rounded-[6px] text-[11.5px] font-medium cursor-pointer transition-all border ${
                        applyMode === "create_new"
                          ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                          : "border-transparent text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                      }`}
                    >
                      {t("Criar novo perfil", "Create new profile")}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-[22px] py-[18px] flex flex-col gap-[16px]">
              {/* Section 1: Inline Quick-Fill for ONLY what needs user action or local secrets */}
              {hasAnyInlineAction && (
                <div className="rounded-[13px] border border-[var(--profile-accent)]/35 bg-[var(--modal-panel)] p-[16px] flex flex-col gap-[13px]">
                  <div className="flex items-center justify-between gap-[10px] flex-wrap">
                    <div className="flex items-center gap-[8px]">
                      <KeyRound className="w-[15px] h-[15px] text-[var(--profile-ink)]" />
                      <h3 className="text-[13.5px] font-bold text-[var(--label-primary)] m-0">
                        {t(
                          "Complete aqui mesmo (somente o que varia por PC ou é sigiloso)",
                          "Complete right here (only PC-specific or secret items)"
                        )}
                      </h3>
                    </div>
                    <span className="text-[11px] text-[var(--label-secondary)]">
                      {t(
                        "Salvo direto no perfil e no Cofre DPAPI",
                        "Saved straight to profile & DPAPI vault"
                      )}
                    </span>
                  </div>

                  {applyMode === "create_new" && (
                    <ForgeFieldLabel label={t("Nome do perfil no Hub", "Profile name in Hub")}>
                      <ForgeTextField
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        placeholder={preview.sourceName}
                      />
                    </ForgeFieldLabel>
                  )}

                  {showUprojectPicker && (
                    <ForgeFieldLabel
                      label={t("Arquivo .uproject neste PC", ".uproject file on this PC")}
                      hint={t(
                        "Não foi localizado automaticamente — indique onde o projeto está clonado na sua máquina.",
                        "Not auto-detected — choose where the project is cloned on your machine."
                      )}
                    >
                      <ForgeTextField
                        value={uprojectPath}
                        onChange={(e) => setUprojectPath(e.target.value)}
                        placeholder="D:\\Unreal Projects\\MeuJogo\\MeuJogo.uproject"
                        actionLabel={t("Procurar .uproject…", "Browse .uproject…")}
                        onAction={() => void handlePickUproject()}
                      />
                    </ForgeFieldLabel>
                  )}

                  {showOutputPicker && (
                    <ForgeFieldLabel
                      label={t("Pasta local de saída das builds", "Local build output folder")}
                      hint={t(
                        "O caminho do PC de origem não existe aqui. Escolha onde salvar builds localmente.",
                        "The source PC folder does not exist here. Pick where to store builds locally."
                      )}
                    >
                      <ForgeTextField
                        value={outputRootDir}
                        onChange={(e) => setOutputRootDir(e.target.value)}
                        placeholder={defaultBuildsRoot || "D:\\Builds"}
                        actionLabel={t("Procurar…", "Browse…")}
                        onAction={() => void handlePickOutputDir()}
                      />
                    </ForgeFieldLabel>
                  )}

                  {showCloudChooser && (
                    <ForgeFieldLabel
                      label={t("Conta Google Drive para este projeto", "Google Drive account for this project")}
                      hint={t(
                        "Escolha qual das suas contas conectadas enviará para o Drive Compartilhado importado.",
                        "Pick which of your connected accounts will upload to the imported Shared Drive."
                      )}
                    >
                      <ForgeSelect
                        value={cloudAccountId}
                        onChange={(e) => setCloudAccountId(e.target.value)}
                      >
                        <option value="">
                          {t("Selecione uma conta Google Drive…", "Select a Google Drive account…")}
                        </option>
                        {googleAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.label} ({acc.email})
                          </option>
                        ))}
                      </ForgeSelect>
                    </ForgeFieldLabel>
                  )}

                  {showCloudConnectPrompt && (
                    <div className="rounded-[10px] border border-[var(--yellow)]/35 bg-[var(--tint-yellow)] px-[12px] py-[10px] flex items-center justify-between gap-[10px] flex-wrap">
                      <div className="flex items-start gap-[8px] min-w-0 flex-1">
                        <Cloud className="w-[15px] h-[15px] text-[var(--yellow)] shrink-0 mt-[2px]" />
                        <div className="flex flex-col gap-[2px]">
                          <span className="text-[12px] font-semibold text-[var(--label-primary)]">
                            {t(
                              "Este perfil envia builds para o Google Drive — conecte sua conta neste PC",
                              "This profile uploads builds to Google Drive — connect your account on this PC"
                            )}
                          </span>
                          <span className="text-[11.5px] text-[var(--label-secondary)]">
                            {t(
                              "A pasta remota já veio configurada. Você pode aplicar o perfil agora e conectar o Google Drive na aba Nuvem em seguida.",
                              "The remote folder is already configured. You can apply the profile now and connect Google Drive in the Cloud tab right after."
                            )}
                          </span>
                        </div>
                      </div>
                      <ForgeButton size="sm" variant="secondary" onClick={onOpenCloudTab}>
                        <ExternalLink className="w-[13px] h-[13px]" />
                        {t("Abrir aba Nuvem", "Open Cloud tab")}
                      </ForgeButton>
                    </div>
                  )}

                  {showSteamInline && (
                    <div className="rounded-[10px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[12px] flex flex-col gap-[8px]">
                      <div className="flex items-center justify-between gap-[8px] flex-wrap">
                        <span className="text-[12px] font-semibold text-[var(--label-primary)] inline-flex items-center gap-[6px]">
                          <Lock className="w-[13px] h-[13px] text-[var(--profile-ink)]" />
                          {t(
                            "Credenciais Steam (omitidas do JSON por segurança)",
                            "Steam credentials (omitted from JSON for security)"
                          )}
                        </span>
                        <span className="text-[11px] text-[var(--label-secondary)]">
                          {t("Opcional agora · vai direto pro Cofre DPAPI", "Optional now · saved to DPAPI vault")}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-[8px]">
                        <ForgeTextField
                          value={steamUsername}
                          onChange={(e) => setSteamUsername(e.target.value)}
                          placeholder={t("Usuário Steam (ex.: build_bot)", "Steam username (e.g. build_bot)")}
                        />
                        <ForgeTextField
                          type="password"
                          value={steamPassword}
                          onChange={(e) => setSteamPassword(e.target.value)}
                          placeholder={t("Senha Steam (opcional preencher agora)", "Steam password (optional now)")}
                        />
                      </div>
                    </div>
                  )}

                  {showWebhookInline && (
                    <div className="rounded-[10px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[12px] flex flex-col gap-[8px]">
                      <div className="flex items-center justify-between gap-[8px] flex-wrap">
                        <span className="text-[12px] font-semibold text-[var(--label-primary)] inline-flex items-center gap-[6px]">
                          <Bell className="w-[13px] h-[13px] text-[var(--profile-ink)]" />
                          {t(
                            "URLs de Webhook (omitidas do JSON por segurança)",
                            "Webhook URLs (omitted from JSON for security)"
                          )}
                        </span>
                        <span className="text-[11px] text-[var(--label-secondary)]">
                          {t("Opcional · cole para ativar alertas neste PC", "Optional · paste to enable alerts on this PC")}
                        </span>
                      </div>
                      <div className="flex flex-col gap-[7px]">
                        {missingWebhooks.map((wh) => (
                          <ForgeFieldLabel
                            key={wh.targetId}
                            label={`${wh.label} (${wh.provider})`}
                          >
                            <ForgeTextField
                              type="password"
                              value={webhookUrls[wh.targetId] ?? ""}
                              onChange={(e) =>
                                setWebhookUrls((prev) => ({
                                  ...prev,
                                  [wh.targetId]: e.target.value,
                                }))
                              }
                              placeholder="https://discord.com/api/webhooks/..."
                            />
                          </ForgeFieldLabel>
                        ))}
                      </div>
                    </div>
                  )}

                  {showOptionalPatToggle && (
                    <div className="flex flex-col gap-[7px]">
                      <button
                        type="button"
                        onClick={() => setShowOptionalPat((v) => !v)}
                        className="self-start text-[11.5px] font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer bg-transparent border-0 p-0"
                      >
                        {showOptionalPat
                          ? t("Ocultar GitHub PAT opcional ▴", "Hide optional GitHub PAT ▴")
                          : t("+ Configurar GitHub PAT global agora (opcional) ▾", "+ Set global GitHub PAT now (optional) ▾")}
                      </button>
                      {showOptionalPat && (
                        <ForgeTextField
                          type="password"
                          value={githubPat}
                          onChange={(e) => setGithubPat(e.target.value)}
                          placeholder="ghp_... / github_pat_..."
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Section 2: Automatically filled & ready items */}
              <div className="flex flex-col gap-[9px]">
                <div className="flex items-center justify-between gap-[10px]">
                  <span className="text-[12.5px] font-bold text-[var(--label-primary)] inline-flex items-center gap-[7px]">
                    <CheckCircle2 className="w-[15px] h-[15px] text-[var(--green)]" />
                    {t(
                      `Preenchido automaticamente (${autoFilledItems.length}) — nada para configurar`,
                      `Auto-filled (${autoFilledItems.length}) — ready out of the box`
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-[8px]">
                  {autoFilledItems.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-[11px] border border-[var(--divider)] bg-[var(--modal-panel)] px-[12px] py-[10px] flex flex-col gap-[4px]"
                    >
                      <div className="flex items-center justify-between gap-[8px]">
                        <span className="text-[12px] font-semibold text-[var(--label-primary)] inline-flex items-center gap-[6px] min-w-0">
                          <Check className="w-[13px] h-[13px] text-[var(--green)] shrink-0" />
                          <span className="truncate">
                            {lang === "en" ? item.titleEn : item.titlePt}
                          </span>
                        </span>
                      </div>
                      {item.valuePreview && (
                        <span className="text-[11.5px] font-medium text-[var(--profile-ink)] truncate">
                          {item.valuePreview}
                        </span>
                      )}
                      <span className="text-[11px] leading-[15px] text-[var(--label-secondary)]">
                        {lang === "en" ? item.detailEn : item.detailPt}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Section 3: Security & privacy transparency notice */}
              <div className="rounded-[11px] border border-[var(--divider)] bg-[var(--fill-tertiary)] px-[13px] py-[10px] flex items-start gap-[9px]">
                <ShieldCheck className="w-[16px] h-[16px] text-[var(--green)] shrink-0 mt-[1px]" />
                <div className="flex flex-col gap-[2px] text-[11.5px] leading-[16px] text-[var(--label-secondary)]">
                  <span className="font-semibold text-[var(--label-primary)]">
                    {t(
                      "O que nunca é exportado por segurança",
                      "What is never exported for security"
                    )}
                  </span>
                  <span>
                    {t(
                      "Senhas/usuários Steam, tokens OAuth/Service Account do Google Drive, GitHub PAT, URLs secretas de Webhooks e chaves de assinatura PAK nunca vão no arquivo .json. Qualquer segredo preenchido acima é gravado apenas no Cofre DPAPI criptografado deste Windows.",
                      "Steam logins, Google Drive OAuth/Service Account tokens, GitHub PATs, secret Webhook URLs, and PAK signing keys are never stored in the .json file. Any secret entered above is saved exclusively into this PC's Windows DPAPI vault."
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="shrink-0 bg-[var(--modal-panel)] border-t border-[var(--divider)] px-[22px] py-[13px] flex items-center justify-between gap-[12px] flex-wrap">
              <div className="flex items-center gap-[8px] text-[12px] text-[var(--label-secondary)]">
                {uprojectPath.trim() ? (
                  <span className="inline-flex items-center gap-[6px] text-[var(--green)] font-medium">
                    <FolderOpen className="w-[14px] h-[14px]" />
                    {t("Projeto pronto para aplicar no Hub", "Project ready to apply in Hub")}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-[6px] text-[var(--yellow)] font-medium">
                    <AlertTriangle className="w-[14px] h-[14px]" />
                    {t(
                      "Selecione o .uproject acima (ou aplique agora e vincule depois)",
                      "Pick the .uproject above (or apply now and link later)"
                    )}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-[8px]">
                <ForgeButton variant="secondary" disabled={applying} onClick={onClose}>
                  {t("Cancelar", "Cancel")}
                </ForgeButton>
                <ForgeButton variant="primary" disabled={applying} onClick={handleConfirm}>
                  {applying ? (
                    <Loader2 className="w-[14px] h-[14px] animate-spin" />
                  ) : (
                    <Check className="w-[14px] h-[14px]" />
                  )}
                  {applyMode === "update_existing" && preview.matchedProfileId
                    ? t("Confirmar e Atualizar Projeto", "Confirm & Update Project")
                    : t("Confirmar e Importar Perfil", "Confirm & Import Profile")}
                </ForgeButton>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return createPortal(content, document.body);
};
