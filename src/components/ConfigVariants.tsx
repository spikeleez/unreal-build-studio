import React, { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import { api } from "../api/tauri";
import type {
  BuildProfile,
  ConfigOverrideOperation,
  ConfigVariant,
  ConfigVariantFilePreview,
  ProjectInspection,
} from "../types/models";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeFieldLabel,
  ForgeModal,
  ForgeSelect,
  ForgeStatusBadge,
} from "./ForgeUI";

export const VARIANTS_FOLDER_NAME = "Build/Variants";

const OPERATION_PREFIX: Record<ConfigOverrideOperation, string> = {
  set: "",
  add_unique: "+",
  add: ".",
  remove: "-",
  clear: "!",
};

export function getSelectedConfigVariant(profile: BuildProfile): string {
  return (profile.unrealConfig.configVariant || "").trim();
}

export function findConfigVariant(
  variants: ConfigVariant[],
  name: string
): ConfigVariant | undefined {
  const wanted = name.trim().toLowerCase();
  return variants.find((v) => v.name.toLowerCase() === wanted);
}

export function withConfigVariant(profile: BuildProfile, name: string): BuildProfile {
  return {
    ...profile,
    unrealConfig: { ...profile.unrealConfig, configVariant: name },
  };
}

export function resolveConfigVariantSelectValue(variants: ConfigVariant[], value: string): string {
  if (!value) return "";
  return findConfigVariant(variants, value)?.name ?? value;
}

/** Option list shared by every variant picker, so all of them stay in sync with the profile field. */
export const ConfigVariantOptions: React.FC<{
  variants: ConfigVariant[];
  value: string;
}> = ({ variants, value }) => {
  const { t } = useI18n();
  const missing = Boolean(value) && !findConfigVariant(variants, value);
  return (
    <>
      <option value="">{t("Padrão do projeto (sem Variant)", "Project default (no Variant)")}</option>
      {variants.map((variant) => (
        <option key={variant.name} value={variant.name}>
          {variant.displayName === variant.name
            ? variant.name
            : `${variant.displayName} (${variant.name})`}
        </option>
      ))}
      {missing && (
        <option value={value}>
          {t(`${value} (não encontrada)`, `${value} (not found)`)}
        </option>
      )}
    </>
  );
};

export const ConfigVariantSelect: React.FC<{
  variants: ConfigVariant[];
  value: string;
  onChange: (name: string) => void;
  disabled?: boolean;
}> = ({ variants, value, onChange, disabled }) => (
  <ForgeSelect
    value={resolveConfigVariantSelectValue(variants, value)}
    onChange={(e) => onChange(e.target.value)}
    disabled={disabled}
  >
    <ConfigVariantOptions variants={variants} value={value} />
  </ForgeSelect>
);

const ConfigVariantPreviewModal: React.FC<{
  open: boolean;
  onClose: () => void;
  uprojectPath: string;
  variant: ConfigVariant | undefined;
}> = ({ open, onClose, uprojectPath, variant }) => {
  const { t } = useI18n();
  const [previews, setPreviews] = useState<ConfigVariantFilePreview[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !variant) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .previewConfigVariant(uprojectPath, variant.name)
      .then((result) => {
        if (!cancelled) setPreviews(result);
      })
      .catch((err) => {
        if (!cancelled) setError(String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, uprojectPath, variant]);

  return (
    <ForgeModal open={open} onClose={onClose} maxWidth="max-w-[760px]">
      <span className="text-[10px] leading-[13px] text-[var(--profile-ink)] uppercase">
        {t("VARIANT DE CONFIG", "CONFIG VARIANT")} / {(variant?.name || "").toUpperCase()}
      </span>
      <h2 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
        {t("Resultado do merge", "Merge result")}
      </h2>
      <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
        {t(
          "É assim que os .ini do projeto ficarão durante a build. Os arquivos originais são restaurados ao final.",
          "This is how the project's .ini files will look during the build. Originals are restored afterwards."
        )}
      </p>

      {loading && (
        <p className="text-[12px] text-[var(--label-secondary)]">{t("Calculando…", "Computing…")}</p>
      )}
      {error && <ForgeCallout tone="red">{error}</ForgeCallout>}

      {!loading &&
        !error &&
        previews.map((preview) => (
          <ForgeCard key={preview.targetRelativePath} className="flex flex-col gap-[10px]">
            <div className="flex flex-wrap items-center justify-between gap-[8px]">
              <span className="font-mono-code text-[12px] text-[var(--label-primary)]">
                {preview.targetRelativePath}
              </span>
              <ForgeStatusBadge tone={preview.targetExists ? "accent" : "yellow"}>
                {preview.targetExists ? t("Mesclado", "Merged") : t("Arquivo novo", "New file")}
              </ForgeStatusBadge>
            </div>
            <div className="flex flex-col gap-[4px]">
              {preview.changes.map((change, index) => (
                <span
                  key={`${change.section}-${change.key}-${index}`}
                  className={`font-mono-code text-[11px] leading-[15px] ${
                    change.applied ? "text-[var(--label-primary)]" : "text-[var(--label-secondary)] line-through"
                  }`}
                >
                  [{change.section}] {OPERATION_PREFIX[change.operation]}
                  {change.key}={change.value}
                  {change.affectedEntries > 0 &&
                    t(
                      `  · substitui ${change.affectedEntries}`,
                      `  · replaces ${change.affectedEntries}`
                    )}
                </span>
              ))}
            </div>
            {preview.warnings.map((warning) => (
              <ForgeCallout key={warning} tone="yellow">
                {warning}
              </ForgeCallout>
            ))}
            <pre className="max-h-[220px] overflow-y-auto rounded-[8px] bg-[var(--surface-code)] border border-[var(--divider)] p-[14px] font-mono-code text-[11px] leading-[16px] text-[var(--profile-ink)] whitespace-pre-wrap break-all">
              {preview.mergedContent}
            </pre>
          </ForgeCard>
        ))}

      <div className="flex justify-end">
        <ForgeButton onClick={onClose}>{t("Fechar", "Close")}</ForgeButton>
      </div>
    </ForgeModal>
  );
};

export const ConfigVariantsCard: React.FC<{
  profile: BuildProfile;
  inspection: ProjectInspection | null;
  onChangeProfile: (p: BuildProfile) => void;
}> = ({ profile, inspection, onChangeProfile }) => {
  const { t } = useI18n();
  const [previewOpen, setPreviewOpen] = useState(false);
  const variants = inspection?.configVariants ?? [];
  const selectedName = getSelectedConfigVariant(profile);
  const selected = findConfigVariant(variants, selectedName);

  return (
    <ForgeCard className="flex flex-col gap-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-[8px]">
        <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
          {t("Variants de config", "Config variants")}
        </h2>
        <ForgeStatusBadge tone={variants.length > 0 ? "accent" : "neutral"}>
          {t(`${variants.length} encontrada(s)`, `${variants.length} found`)}
        </ForgeStatusBadge>
      </div>
      <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
        {t(
          `Cada pasta em ${VARIANTS_FOLDER_NAME}/<Nome>/ do projeto pode trazer .ini parciais (ex.: Config/DefaultEngine.ini). Só as chaves listadas sobrescrevem as do projeto durante a build; o resto continua igual e os originais são restaurados no final.`,
          `Each ${VARIANTS_FOLDER_NAME}/<Name>/ folder in the project may hold partial .ini files (e.g. Config/DefaultEngine.ini). Only the listed keys override the project's during the build; everything else stays and originals are restored afterwards.`
        )}
      </p>

      {variants.length === 0 ? (
        <ForgeCallout tone="accent">
          {t(
            `Nenhuma Variant encontrada. Crie ${VARIANTS_FOLDER_NAME}/NoSteam/Config/DefaultEngine.ini com, por exemplo, [OnlineSubsystem] DefaultPlatformService=Null.`,
            `No variants found. Create ${VARIANTS_FOLDER_NAME}/NoSteam/Config/DefaultEngine.ini with, for example, [OnlineSubsystem] DefaultPlatformService=Null.`
          )}
        </ForgeCallout>
      ) : (
        <>
          <ForgeFieldLabel label={t("Variant usada na build", "Variant used for the build")}>
            <ConfigVariantSelect
              variants={variants}
              value={selectedName}
              onChange={(name) => onChangeProfile(withConfigVariant(profile, name))}
            />
          </ForgeFieldLabel>

          {selectedName && !selected && (
            <ForgeCallout tone="yellow">
              {t(
                `A Variant "${selectedName}" não existe neste projeto. A build vai falhar se ela também não existir na branch sincronizada.`,
                `Variant "${selectedName}" does not exist in this project. The build will fail unless it exists on the synced branch.`
              )}
            </ForgeCallout>
          )}

          {selected && (
            <div className="flex flex-col gap-[8px]">
              {selected.description && (
                <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                  {selected.description}
                </p>
              )}
              <div className="flex flex-wrap gap-[6px]">
                {selected.files.map((file) => (
                  <ForgeStatusBadge key={file.targetRelativePath} tone="neutral">
                    {file.targetRelativePath}
                  </ForgeStatusBadge>
                ))}
                {selected.ignoredFiles.map((file) => (
                  <ForgeStatusBadge
                    key={file}
                    tone="yellow"
                    title={t("Ignorado: apenas .ini são aplicados", "Ignored: only .ini files are applied")}
                  >
                    {file}
                  </ForgeStatusBadge>
                ))}
              </div>
              <div>
                <ForgeButton onClick={() => setPreviewOpen(true)} disabled={selected.files.length === 0}>
                  {t("Ver resultado do merge", "Preview merge result")}
                </ForgeButton>
              </div>
            </div>
          )}
        </>
      )}

      <ConfigVariantPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        uprojectPath={profile.uprojectPath}
        variant={selected}
      />
    </ForgeCard>
  );
};
