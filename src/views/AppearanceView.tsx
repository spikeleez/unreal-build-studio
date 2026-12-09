import React from "react";
import { motion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Palette,
  PanelLeft,
  ShieldAlert,
  Sparkles,
  SunMoon,
} from "lucide-react";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import { useMotionTokens } from "../components/motion/MotionPreference";
import {
  ForgeButton,
  ForgeCard,
  ForgeFooterBar,
  ForgePageHeader,
  ForgeStatusBadge,
  ForgeSwitch,
  type ScreenId,
} from "../components/ForgeUI";
import { useI18n } from "../i18n";
import type {
  AppAuraState,
  ProfileAccentColor,
  SidebarMode,
  ThemeMode,
} from "../types/models";
import { getAccentMeta, PROFILE_ACCENTS } from "../utils/format";

const THEME_OPTIONS: {
  id: ThemeMode;
  ptTitle: string;
  enTitle: string;
  ptDesc: string;
  enDesc: string;
  bg: string;
  cardBg: string;
  border: string;
  dotColor: string;
}[] = [
  {
    id: "light",
    ptTitle: "Claro",
    enTitle: "Light",
    ptDesc: "Superfície diurna nítida com contraste suave.",
    enDesc: "Crisp daylight surface with soft contrast.",
    bg: "#f5f7fb",
    cardBg: "#ffffff",
    border: "rgba(15, 23, 42, 0.14)",
    dotColor: "#1c1c1e",
  },
  {
    id: "dark",
    ptTitle: "Cinza (Studio)",
    enTitle: "Gray (Studio)",
    ptDesc: "Equilíbrio clássico para jornadas longas.",
    enDesc: "Balanced studio gray for long build sessions.",
    bg: "#1e1e1e",
    cardBg: "#2a2b2f",
    border: "rgba(255, 255, 255, 0.14)",
    dotColor: "#e6e6e6",
  },
  {
    id: "onyx",
    ptTitle: "Escuro (Onyx)",
    enTitle: "Dark (Onyx)",
    ptDesc: "Contraste profundo que realça gradientes e partículas.",
    enDesc: "Deep obsidian surface highlighting gradients and particles.",
    bg: "#050507",
    cardBg: "#111216",
    border: "rgba(255, 255, 255, 0.12)",
    dotColor: "#ffffff",
  },
];

const AURA_PREVIEW_STATES: {
  id: AppAuraState | null;
  pt: string;
  en: string;
  swatch: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: null, pt: "Automático (Hub sem cor)", en: "Auto (Theme neutral)", swatch: "transparent", icon: Sparkles },
  { id: "idle", pt: "Repouso (Sem cor)", en: "Idle (Theme pure)", swatch: "var(--label-secondary)", icon: Palette },
  { id: "running", pt: "Buildando (Azul)", en: "Building (Blue)", swatch: "#0091ff", icon: Activity },
  { id: "warning", pt: "Warning (Amarelo)", en: "Warning (Yellow)", swatch: "#ffd600", icon: AlertTriangle },
  { id: "steam_guard", pt: "Steam Guard (Amarelo)", en: "Steam Guard (Yellow)", swatch: "#f59e0b", icon: ShieldAlert },
  { id: "success", pt: "Sucesso (Verde)", en: "Success (Green)", swatch: "#30d158", icon: CheckCircle2 },
  { id: "failed", pt: "Erro (Vermelho)", en: "Error (Red)", swatch: "#ff4245", icon: AlertTriangle },
];

export const AppearanceView: React.FC<{
  theme: ThemeMode;
  appAccent: ProfileAccentColor;
  particlesEnabled: boolean;
  sidebarMode: SidebarMode;
  auraState: AppAuraState;
  previewAuraState: AppAuraState | null;
  onChangeTheme: (theme: ThemeMode, ev?: React.MouseEvent<HTMLButtonElement>) => void;
  onChangeAppAccent: (accent: ProfileAccentColor, ev?: React.MouseEvent<HTMLButtonElement>) => void;
  onToggleParticles: (enabled: boolean) => void;
  onChangeSidebarMode: (mode: SidebarMode) => void;
  onSetPreviewAuraState: (state: AppAuraState | null) => void;
  onNavigate: (screen: ScreenId) => void;
}> = ({
  theme,
  appAccent,
  particlesEnabled,
  sidebarMode,
  auraState,
  previewAuraState,
  onChangeTheme,
  onChangeAppAccent,
  onToggleParticles,
  onChangeSidebarMode,
  onSetPreviewAuraState,
  onNavigate,
}) => {
  const { t, lang } = useI18n();
  const motionTokens = useMotionTokens();
  const activeMeta = getAccentMeta(appAccent);

  const auraBadgeLabel = () => {
    switch (auraState) {
      case "running":
        return t("Aura ativa: Buildando (Azul)", "Active aura: Building (Blue)");
      case "warning":
        return t("Aura ativa: Warnings na build (Amarelo)", "Active aura: Warnings (Yellow)");
      case "steam_guard":
        return t("Aura ativa: Steam Guard (Amarelo)", "Active aura: Steam Guard (Yellow)");
      case "success":
        return t("Aura ativa: Build concluída (Verde)", "Active aura: Build succeeded (Green)");
      case "failed":
        return t("Aura ativa: Erro na build (Vermelho)", "Active aura: Build error (Red)");
      case "idle":
      default:
        return t("Sem cor extra · Seguindo o tema", "Theme neutral · No background tint");
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t("ESTÚDIO   /   APARÊNCIA", "STUDIO   /   APPEARANCE")}
        rightMeta={`${t("COR GLOBAL", "GLOBAL ACCENT")}     ·     ${
          lang === "en" ? activeMeta.labelEn : activeMeta.label
        }`}
        title={t("Cores, gradientes & atmosfera.", "Colors, gradients & atmosphere.")}
        subtitle={t(
          "O plano de fundo segue fielmente o tema escolhido e permanece neutro no Hub — cores vibrantes iluminam o app apenas durante builds, avisos e conclusão.",
          "The background stays pure and faithful to your selected theme in the Hub — status colors illuminate the app strictly during active builds and brief completion."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        {/* 1. Global App Accent & Reactive Gradient */}
        <ForgeCard highlighted className="flex flex-col gap-[16px]">
          <div className="flex items-start justify-between gap-[16px] flex-wrap">
            <div className="flex flex-col gap-[4px]">
              <div className="flex items-center gap-[8px]">
                <Palette className="w-[16px] h-[16px] text-[var(--profile-ink)]" />
                <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                  {t("Cor & gradiente do aplicativo", "App accent & gradient")}
                </h2>
              </div>
              <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
                {t(
                  "Define apenas a cor de destaque dos botões e abas selecionadas. O fundo do aplicativo segue sempre a cor pura do tema.",
                  "Applies only to interactive buttons and active tabs. The window background always remains faithful to the selected theme."
                )}
              </p>
            </div>
            <div className="flex items-center gap-[8px] px-[10px] py-[5px] rounded-full border border-[var(--divider)] bg-[var(--fill-primary)]">
              <span
                className="w-[14px] h-[14px] rounded-full"
                style={{
                  background: `linear-gradient(135deg, ${activeMeta.hex}, ${activeMeta.hexEnd})`,
                }}
              />
              <span className="text-[11.5px] font-semibold text-[var(--label-primary)]">
                {lang === "en" ? activeMeta.labelEn : activeMeta.label}
              </span>
              <span className="text-[10.5px] font-mono-code text-[var(--label-secondary)]">
                {activeMeta.hex} → {activeMeta.hexEnd}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-[10px]">
            {PROFILE_ACCENTS.map((acc) => {
              const selected = appAccent === acc.id;
              return (
                <motion.button
                  key={acc.id}
                  type="button"
                  whileHover={{ y: -2, scale: 1.01 }}
                  whileTap={{ scale: 0.97 }}
                  transition={motionTokens.indicator}
                  onClick={(e) => onChangeAppAccent(acc.id, e)}
                  className={`group relative rounded-[12px] border p-[12px] flex items-center gap-[11px] text-left transition-all cursor-pointer overflow-hidden ${
                    selected
                      ? "border-[var(--profile-accent)] bg-[var(--fill-hover)] shadow-sm"
                      : "border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)]"
                  }`}
                >
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 opacity-15 pointer-events-none"
                      style={{
                        background: `linear-gradient(135deg, ${acc.hex}, ${acc.hexEnd})`,
                      }}
                    />
                  )}
                  <span
                    className="relative w-[30px] h-[30px] rounded-[9px] shrink-0 flex items-center justify-center shadow-sm transition-transform duration-200 group-hover:scale-105"
                    style={{
                      background: `linear-gradient(135deg, ${acc.hex} 0%, ${acc.hexEnd} 100%)`,
                      boxShadow: selected
                        ? `0 6px 16px -4px ${acc.hex}88`
                        : "inset 0 1px 0 rgba(255,255,255,0.28)",
                    }}
                  >
                    {selected && (
                      <Check
                        className={`w-[15px] h-[15px] stroke-[2.5] ${
                          acc.darkTextOnAccent ? "text-[#0d1317]" : "text-white"
                        }`}
                      />
                    )}
                  </span>
                  <span className="relative flex flex-col min-w-0">
                    <span className="text-[12.5px] leading-[16px] font-semibold text-[var(--label-primary)] truncate">
                      {lang === "en" ? acc.labelEn : acc.label}
                    </span>
                    <span className="text-[10px] leading-[13px] font-mono-code text-[var(--label-secondary)] truncate">
                      {acc.hex}
                    </span>
                  </span>
                </motion.button>
              );
            })}
          </div>
        </ForgeCard>

        {/* 2. Theme Surface Cards */}
        <ForgeCard className="flex flex-col gap-[14px]">
          <div className="flex items-center justify-between gap-[12px] flex-wrap">
            <div className="flex items-center gap-[8px]">
              <SunMoon className="w-[16px] h-[16px] text-[var(--profile-ink)]" />
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                {t("Superfície & contraste", "Surface & contrast")}
              </h2>
            </div>
            <span className="text-[11.5px] text-[var(--label-secondary)]">
              {t("Transição radial sincronizada", "Synced radial transition")}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-[12px]">
            {THEME_OPTIONS.map((opt) => {
              const active = theme === opt.id;
              return (
                <motion.button
                  key={opt.id}
                  type="button"
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.985 }}
                  transition={motionTokens.indicator}
                  onClick={(e) => onChangeTheme(opt.id, e)}
                  className={`rounded-[12px] border p-[14px] flex flex-col gap-[10px] text-left transition-all cursor-pointer ${
                    active
                      ? "border-[var(--profile-accent)] bg-[var(--fill-hover)]"
                      : "border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)]"
                  }`}
                >
                  <div
                    className="h-[58px] w-full rounded-[9px] p-[8px] flex flex-col justify-between overflow-hidden relative"
                    style={{
                      backgroundColor: opt.bg,
                      border: `1px solid ${opt.border}`,
                    }}
                  >
                    <div
                      className="absolute -right-[10px] -top-[14px] w-[68px] h-[68px] rounded-full opacity-35 blur-[12px]"
                      style={{
                        background: `linear-gradient(135deg, ${activeMeta.hex}, ${activeMeta.hexEnd})`,
                      }}
                    />
                    <div className="flex items-center justify-between relative z-10">
                      <span
                        className="w-[24px] h-[6px] rounded-full opacity-75"
                        style={{ backgroundColor: opt.dotColor }}
                      />
                      <span
                        className="w-[16px] h-[6px] rounded-full"
                        style={{
                          background: `linear-gradient(90deg, ${activeMeta.hex}, ${activeMeta.hexEnd})`,
                        }}
                      />
                    </div>
                    <div
                      className="h-[22px] w-full rounded-[6px] relative z-10"
                      style={{
                        backgroundColor: opt.cardBg,
                        border: `1px solid ${opt.border}`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-[8px]">
                    <span className="text-[13px] font-semibold text-[var(--label-primary)]">
                      {t(opt.ptTitle, opt.enTitle)}
                    </span>
                    {active && (
                      <ForgeStatusBadge tone="accent">
                        {t("Ativo", "Active")}
                      </ForgeStatusBadge>
                    )}
                  </div>
                  <p className="text-[11.5px] leading-[15px] text-[var(--label-secondary)] m-0">
                    {t(opt.ptDesc, opt.enDesc)}
                  </p>
                </motion.button>
              );
            })}
          </div>
        </ForgeCard>

        {/* 3. Antigravity Reactive Particles & Interactive Build Aura */}
        <ForgeCard className="flex flex-col gap-[16px]">
          <div className="flex items-start justify-between gap-[16px] flex-wrap">
            <div className="flex flex-col gap-[4px] max-w-[580px]">
              <div className="flex items-center gap-[8px]">
                <Sparkles className="w-[16px] h-[16px] text-[var(--profile-ink)]" />
                <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                  {t(
                    "Partículas & fundo reativo ao status",
                    "Interactive particles & build-reactive aura"
                  )}
                </h2>
              </div>
              <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
                {t(
                  "Campo denso com átomos preenchidos que reagem ao cursor. Sem cor no Hub, Azul ao buildar, Amarelo para Warning/Steam Guard, Vermelho no erro e Verde temporário ao concluir.",
                  "Dense filled atomic spheres reacting to your cursor. Neutral in the Hub, Blue while building, Yellow on Warning/Steam Guard, Red on error, and brief celebratory Green upon completion."
                )}
              </p>
            </div>
            <ForgeSwitch checked={particlesEnabled} onChange={onToggleParticles} />
          </div>

          <div className="border-t border-[var(--divider)] pt-[14px] flex flex-col gap-[10px]">
            <div className="flex items-center justify-between gap-[12px] flex-wrap">
              <span className="text-[12px] font-semibold text-[var(--label-primary)]">
                {t("Simular reação visual do aplicativo", "Preview reactive build state")}
              </span>
              <ForgeStatusBadge
                tone={
                  auraState === "success"
                    ? "green"
                    : auraState === "failed"
                    ? "red"
                    : auraState === "warning" || auraState === "steam_guard"
                    ? "yellow"
                    : auraState === "running"
                    ? "cyan"
                    : "neutral"
                }
              >
                {auraBadgeLabel()}
              </ForgeStatusBadge>
            </div>

            <div className="flex flex-wrap gap-[8px]">
              {AURA_PREVIEW_STATES.map((st) => {
                const active = previewAuraState === st.id;
                const Icon = st.icon;
                return (
                  <button
                    key={String(st.id)}
                    type="button"
                    onClick={() => onSetPreviewAuraState(st.id)}
                    className={`h-[34px] px-[12px] rounded-[10px] border text-[12px] font-medium flex items-center gap-[7px] transition-all cursor-pointer ${
                      active
                        ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                        : "border-[var(--divider)] bg-[var(--fill-primary)] text-[var(--label-secondary)] hover:bg-[var(--fill-hover)] hover:text-[var(--label-primary)]"
                    }`}
                  >
                    {st.swatch !== "transparent" ? (
                      <span
                        className="w-[8px] h-[8px] rounded-full shrink-0"
                        style={{ backgroundColor: st.swatch }}
                      />
                    ) : (
                      <Icon className="w-[14px] h-[14px]" />
                    )}
                    <span>{t(st.pt, st.en)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-[var(--divider)] pt-[14px] flex items-center justify-between gap-[16px] flex-wrap">
            <div className="flex items-center gap-[8px]">
              <PanelLeft className="w-[15px] h-[15px] text-[var(--label-secondary)]" />
              <div className="flex flex-col gap-[1px]">
                <span className="text-[12.5px] font-semibold text-[var(--label-primary)]">
                  {t("Modo da barra lateral", "Sidebar layout")}
                </span>
                <span className="text-[11px] text-[var(--label-secondary)]">
                  {t(
                    "Alterne entre rótulos completos ou ícones compactos.",
                    "Switch between labeled navigation or compact icons."
                  )}
                </span>
              </div>
            </div>
            <div className="h-[34px] rounded-[11px] bg-[var(--segmented-bg)] p-[3px] flex items-center gap-[2px]">
              {(
                [
                  { id: "expanded" as SidebarMode, pt: "Expandida", en: "Expanded" },
                  { id: "compact" as SidebarMode, pt: "Compacta", en: "Compact" },
                ] as const
              ).map((m) => {
                const active = sidebarMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeSidebarMode(m.id)}
                    className={`relative h-full px-[12px] rounded-[8px] text-[12px] cursor-pointer transition-colors ${
                      active
                        ? "text-[var(--label-primary)] font-semibold"
                        : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="appearance-sidebar-mode"
                        transition={motionTokens.indicator}
                        className="absolute inset-0 rounded-[8px] bg-[var(--segmented-active-bg)] shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{t(m.pt, m.en)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </ForgeCard>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${t("APARÊNCIA GLOBAL", "GLOBAL APPEARANCE")}     ·     ${
          lang === "en" ? activeMeta.labelEn : activeMeta.label
        }`}
      >
        <ForgeButton onClick={() => onNavigate("overview")}>
          {t("Voltar ao Hub", "Back to Hub")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};
