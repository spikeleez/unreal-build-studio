import React, { useEffect, useState } from "react";
import { api } from "../../api/tauri";
import { useI18n } from "../../i18n";
import type {
  BuildProfile,
  ConfigOverrideOperation,
  ConfigVariant,
  ConfigVariantFilePreview,
} from "../../types/models";
import { ForgeCallout, ForgeSelect } from "../ForgeUI";
import { SurfaceDisclosure, SurfaceRow } from "../surface/ForgeSurface";

const OPERATION_PREFIX: Record<ConfigOverrideOperation, string> = {
  set: "",
  add_unique: "+",
  add: ".",
  remove: "-",
  clear: "!",
};

function findConfigVariant(variants: ConfigVariant[], name: string): ConfigVariant | undefined {
  const wanted = name.trim().toLowerCase();
  return variants.find((v) => v.name.toLowerCase() === wanted);
}

/** Which `Build/Variants` folder overrides the project .ini files during the build. */
export const ConfigVariantRow: React.FC<{
  profile: BuildProfile;
  variants: ConfigVariant[];
  onChangeProfile: (profile: BuildProfile) => void;
}> = ({ profile, variants, onChangeProfile }) => {
  const { t } = useI18n();
  const selectedName = profile.unrealConfig.configVariant.trim();
  const selected = findConfigVariant(variants, selectedName);
  const missing = Boolean(selectedName) && !selected;

  return (
    <SurfaceRow
      label={t("Variante de config", "Config variant")}
      hint={
        missing
          ? t(
              "Não existe neste projeto. A build falha se ela também não existir na branch.",
              "Not in this project. The build fails unless the branch has it."
            )
          : selected?.description ||
            t("Troca os .ini só durante a build.", "Swaps the .ini files only during the build.")
      }
    >
      <ForgeSelect
        aria-label={t("Variante de config", "Config variant")}
        value={selected?.name ?? selectedName}
        onChange={(e) =>
          onChangeProfile({
            ...profile,
            unrealConfig: { ...profile.unrealConfig, configVariant: e.target.value },
          })
        }
      >
        <option value="">{t("Nenhuma", "None")}</option>
        {variants.map((variant) => (
          <option key={variant.name} value={variant.name}>
            {variant.displayName}
          </option>
        ))}
        {missing && (
          <option value={selectedName}>
            {t(`${selectedName} (não encontrada)`, `${selectedName} (not found)`)}
          </option>
        )}
      </ForgeSelect>
    </SurfaceRow>
  );
};

const VariantFilePreview: React.FC<{ preview: ConfigVariantFilePreview }> = ({ preview }) => {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-[8px] min-w-0">
      <span className="font-mono-code text-[12px] leading-[16px] text-[var(--label-primary)] break-all">
        {preview.targetRelativePath}
        {!preview.targetExists && ` · ${t("arquivo novo", "new file")}`}
      </span>
      <div className="flex flex-col gap-[3px]">
        {preview.changes.map((change, index) => (
          <span
            key={`${change.section}-${change.key}-${index}`}
            className={`font-mono-code text-[11px] leading-[15px] break-all ${
              change.applied
                ? "text-[var(--label-primary)]"
                : "text-[var(--label-secondary)] line-through"
            }`}
          >
            [{change.section}] {OPERATION_PREFIX[change.operation]}
            {change.key}={change.value}
          </span>
        ))}
      </div>
      {preview.warnings.map((warning) => (
        <ForgeCallout key={warning} tone="yellow">
          {warning}
        </ForgeCallout>
      ))}
      <pre className="m-0 max-h-[200px] overflow-y-auto rounded-[9px] bg-[var(--surface-code)] border border-[var(--divider)] p-[12px] font-mono-code text-[11px] leading-[16px] text-[var(--label-secondary)] whitespace-pre-wrap break-all">
        {preview.mergedContent}
      </pre>
    </div>
  );
};

const VariantMergeResult: React.FC<{ uprojectPath: string; variantName: string }> = ({
  uprojectPath,
  variantName,
}) => {
  const { t } = useI18n();
  const [previews, setPreviews] = useState<ConfigVariantFilePreview[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPreviews(null);
    setError(null);
    api
      .previewConfigVariant(uprojectPath, variantName)
      .then((result) => {
        if (!cancelled) setPreviews(result);
      })
      .catch((err) => {
        if (!cancelled) setError(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [uprojectPath, variantName]);

  if (error) return <ForgeCallout tone="red">{error}</ForgeCallout>;
  if (!previews) {
    return (
      <p className="m-0 text-[12px] leading-[16px] text-[var(--label-secondary)]">
        {t("Calculando…", "Computing…")}
      </p>
    );
  }
  return (
    <>
      {previews.map((preview) => (
        <VariantFilePreview key={preview.targetRelativePath} preview={preview} />
      ))}
    </>
  );
};

/** How the .ini files end up during the build with the chosen variant. */
export const ConfigVariantPreview: React.FC<{
  profile: BuildProfile;
  variants: ConfigVariant[];
}> = ({ profile, variants }) => {
  const { t } = useI18n();
  const selected = findConfigVariant(variants, profile.unrealConfig.configVariant);
  if (!selected || selected.files.length === 0) return null;

  return (
    <SurfaceDisclosure
      id="unreal_variant"
      title={t("Resultado da variante", "Variant result")}
      summary={selected.displayName}
    >
      {selected.ignoredFiles.length > 0 && (
        <ForgeCallout tone="yellow">
          {t("Ignorados, porque só .ini são aplicados: ", "Ignored, only .ini files apply: ")}
          {selected.ignoredFiles.join(", ")}
        </ForgeCallout>
      )}
      <VariantMergeResult uprojectPath={profile.uprojectPath} variantName={selected.name} />
    </SurfaceDisclosure>
  );
};
