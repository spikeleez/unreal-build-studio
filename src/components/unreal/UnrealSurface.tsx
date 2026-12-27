import React, { useState } from "react";
import { Copy } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useI18n } from "../../i18n";
import type { EngineInstallation, UnrealBuildConfig } from "../../types/models";
import { buildSteamRecommendedUnrealConfig, resolveEngineForProfile } from "../../utils/format";
import {
  ForgeButton,
  ForgeCallout,
  ForgeConfirmDialog,
  ForgeSelect,
  ForgeTextField,
} from "../ForgeUI";
import {
  SurfaceBody,
  SurfaceDisclosure,
  SurfaceRow,
  SurfaceRows,
  SurfaceSection,
} from "../surface/ForgeSurface";
import { ConfigVariantPreview, ConfigVariantRow } from "./ConfigVariants";
import { DedicatedServerSection } from "./DedicatedServerSection";
import { MapSelectionSection } from "./MapSelectionSection";
import { PipelineHooksSection } from "./PipelineHooksSection";
import {
  UnrealArgumentsSection,
  UnrealLocalizationRows,
  UnrealSigningSection,
} from "./UnrealArgumentsSection";
import { UNREAL_FLAG_GROUPS } from "./unrealFlags";
import { UnrealFlagSection } from "./UnrealFlagSection";

const GAME_TARGET_TYPES: readonly string[] = ["Game", "Client"];

function isOlderThan(engine: EngineInstallation, association: string): boolean {
  const match = /^(\d+)\.(\d+)/.exec(association.trim());
  if (!match || engine.majorVersion <= 0) return false;
  const [major, minor] = [Number(match[1]), Number(match[2])];
  return (
    engine.majorVersion < major || (engine.majorVersion === major && engine.minorVersion < minor)
  );
}

export const UnrealSurface: React.FC<SurfaceProps<"unreal">> = () => {
  const { t } = useI18n();
  const {
    changeProfile,
    engines,
    inspection,
    profile,
    refreshProjectAndGit,
    showToast,
    uatPreviewCmd,
  } = useWorkspace();
  const [confirmingReset, setConfirmingReset] = useState(false);

  const config = profile.unrealConfig;
  const association = inspection?.engineAssociation ?? "";
  const engine = resolveEngineForProfile(profile, engines, association);
  const targets = inspection?.targets ?? [];
  const gameTargets = targets.filter((target) => GAME_TARGET_TYPES.includes(target.targetType));
  const variants = inspection?.configVariants ?? [];

  const patch = (partial: Partial<UnrealBuildConfig>) =>
    changeProfile({ ...profile, unrealConfig: { ...config, ...partial } });

  const resetFlags = () => {
    changeProfile({ ...profile, unrealConfig: buildSteamRecommendedUnrealConfig(config) });
    setConfirmingReset(false);
  };

  const copyCommand = async () => {
    await navigator.clipboard.writeText(uatPreviewCmd);
    showToast(t("Comando copiado.", "Command copied."));
  };

  return (
    <SurfaceBody>
      <SurfaceSection>
        <SurfaceRows>
          <SurfaceRow label="Unreal Engine" hint={engine?.installDir}>
            <ForgeSelect
              aria-label="Unreal Engine"
              value={profile.engineIdOverride ?? ""}
              onChange={(e) =>
                changeProfile({ ...profile, engineIdOverride: e.target.value || null })
              }
            >
              <option value="">
                {association
                  ? t(`Do projeto (${association})`, `From project (${association})`)
                  : t("Do projeto", "From project")}
              </option>
              {engines.map((option) => (
                <option key={option.installDir} value={option.id}>
                  {option.name}
                </option>
              ))}
            </ForgeSelect>
          </SurfaceRow>
          <SurfaceRow label="Target" hint={t("O que a build gera.", "What the build produces.")}>
            {gameTargets.length > 0 ? (
              <ForgeSelect
                aria-label="Target"
                value={config.targetName || gameTargets[0].name}
                onChange={(e) => patch({ targetName: e.target.value })}
              >
                {gameTargets.map((target) => (
                  <option key={target.name} value={target.name}>
                    {target.name}
                  </option>
                ))}
              </ForgeSelect>
            ) : (
              <ForgeTextField
                aria-label="Target"
                value={config.targetName}
                onChange={(e) => patch({ targetName: e.target.value })}
                placeholder={inspection?.projectName || t("Do projeto", "From project")}
              />
            )}
          </SurfaceRow>
          {(variants.length > 0 || config.configVariant.trim()) && (
            <ConfigVariantRow
              profile={profile}
              variants={variants}
              onChangeProfile={changeProfile}
            />
          )}
        </SurfaceRows>
        {engine && isOlderThan(engine, association) && (
          <ForgeCallout tone="yellow">
            {t(
              `O projeto foi salvo na Unreal ${association}. Compilar na ${engine.version} pode falhar.`,
              `The project was saved with Unreal ${association}. Building with ${engine.version} may fail.`
            )}
          </ForgeCallout>
        )}
      </SurfaceSection>

      <MapSelectionSection
        config={config}
        maps={inspection?.maps ?? []}
        onPatch={patch}
        onRescan={() => void refreshProjectAndGit(profile, false)}
      />

      <SurfaceSection
        title={t("Avançado", "Advanced")}
        action={
          <ForgeButton size="sm" variant="ghost" onClick={() => setConfirmingReset(true)}>
            {t("Restaurar recomendado", "Restore recommended")}
          </ForgeButton>
        }
      >
        <div className="flex flex-col gap-[8px]">
          {UNREAL_FLAG_GROUPS.map((group) => (
            <UnrealFlagSection key={group.id} group={group} config={config} onPatch={patch}>
              {group.id === "cook" && <UnrealLocalizationRows config={config} onPatch={patch} />}
            </UnrealFlagSection>
          ))}
          <DedicatedServerSection
            config={config}
            onPatch={patch}
            targets={targets.filter((target) => target.targetType === "Server")}
          />
          <UnrealArgumentsSection config={config} onPatch={patch} />
          <UnrealSigningSection config={config} onPatch={patch} />
          <PipelineHooksSection profile={profile} onChangeProfile={changeProfile} />
          <ConfigVariantPreview profile={profile} variants={variants} />
          <SurfaceDisclosure id="unreal_command" title={t("Comando gerado", "Generated command")}>
            {uatPreviewCmd ? (
              <>
                <pre className="m-0 max-h-[220px] overflow-y-auto rounded-[9px] bg-[var(--surface-code)] border border-[var(--divider)] p-[12px] font-mono-code text-[11px] leading-[16px] text-[var(--label-secondary)] whitespace-pre-wrap break-all">
                  {uatPreviewCmd}
                </pre>
                <div>
                  <ForgeButton size="sm" onClick={() => void copyCommand()}>
                    <Copy className="w-[13px] h-[13px]" />
                    {t("Copiar", "Copy")}
                  </ForgeButton>
                </div>
              </>
            ) : (
              <p className="m-0 text-[12px] leading-[16px] text-[var(--label-secondary)]">
                {t("Sem engine para este projeto.", "No engine for this project.")}
              </p>
            )}
          </SurfaceDisclosure>
        </div>
      </SurfaceSection>

      <ForgeConfirmDialog
        open={confirmingReset}
        tone="primary"
        title={t("Restaurar as opções recomendadas?", "Restore the recommended options?")}
        message={t(
          "Pacote, cook, etapas e argumentos extras voltam ao padrão. Mapas, engine e chaves ficam como estão.",
          "Package, cook, stages and extra arguments go back to default. Maps, engine and keys stay as they are."
        )}
        confirmLabel={t("Restaurar", "Restore")}
        cancelLabel={t("Cancelar", "Cancel")}
        onConfirm={resetFlags}
        onCancel={() => setConfirmingReset(false)}
      />
    </SurfaceBody>
  );
};
