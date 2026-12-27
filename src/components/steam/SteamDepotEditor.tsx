import React, { useId, useState } from "react";
import { ArrowRight, ChevronDown, Plus, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../../api/tauri";
import { useI18n } from "../../i18n";
import type { SteamDepotConfig, SteamFileMapping } from "../../types/models";
import { suggestDepotId } from "../../utils/steamReadiness";
import {
  ForgeButton,
  ForgeCheckbox,
  ForgeConfirmDialog,
  ForgeFieldLabel,
  ForgeSelect,
  ForgeSwitch,
  ForgeTextField,
} from "../ForgeUI";
import { useMotionTokens } from "../motion/MotionPreference";
import { DraftTextField } from "../DraftTextField";

const DEFAULT_MAPPING: SteamFileMapping = { localPath: "*", depotPath: ".", recursive: true };

function createDepot(position: number): SteamDepotConfig {
  return {
    id: crypto.randomUUID(),
    enabled: true,
    label: `Depot ${position}`,
    depotId: "",
    sourceTarget: "client",
    contentRootOverride: "",
    fileMappings: [DEFAULT_MAPPING],
    fileExclusions: ["*.pdb"],
    installScript: "",
    fileProperties: [],
  };
}

function parseList(raw: string): string[] {
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const DepotFileRules: React.FC<{
  mappings: SteamFileMapping[];
  onChange: (mappings: SteamFileMapping[]) => void;
}> = ({ mappings, onChange }) => {
  const { t } = useI18n();
  const patch = (index: number, partial: Partial<SteamFileMapping>) =>
    onChange(mappings.map((mapping, i) => (i === index ? { ...mapping, ...partial } : mapping)));

  return (
    <ForgeFieldLabel label={t("Arquivos incluídos", "Included files")}>
      <div className="flex flex-col gap-[8px]">
        {mappings.map((mapping, index) => (
          <div key={index} className="flex flex-wrap items-center gap-[8px]">
            <div className="flex-1 min-w-[120px]">
              <ForgeTextField
                aria-label={t("Arquivos na build", "Files in the build")}
                title={t("Arquivos na build", "Files in the build")}
                value={mapping.localPath}
                onChange={(e) => patch(index, { localPath: e.target.value })}
              />
            </div>
            <ArrowRight className="w-[14px] h-[14px] text-[var(--label-secondary)] shrink-0" />
            <div className="flex-1 min-w-[120px]">
              <ForgeTextField
                aria-label={t("Pasta no depot", "Folder in the depot")}
                title={t("Pasta no depot", "Folder in the depot")}
                value={mapping.depotPath}
                onChange={(e) => patch(index, { depotPath: e.target.value })}
              />
            </div>
            <ForgeCheckbox
              checked={mapping.recursive}
              onChange={(recursive) => patch(index, { recursive })}
              label={t("Subpastas", "Subfolders")}
            />
            <ForgeButton
              size="sm"
              variant="ghost"
              aria-label={t("Remover regra", "Remove rule")}
              title={t("Remover regra", "Remove rule")}
              onClick={() => onChange(mappings.filter((_, i) => i !== index))}
            >
              <X className="w-[14px] h-[14px]" />
            </ForgeButton>
          </div>
        ))}
        <div>
          <ForgeButton size="sm" onClick={() => onChange([...mappings, DEFAULT_MAPPING])}>
            <Plus className="w-[14px] h-[14px]" />
            {t("Regra", "Rule")}
          </ForgeButton>
        </div>
      </div>
    </ForgeFieldLabel>
  );
};

const DepotDetails: React.FC<{
  depot: SteamDepotConfig;
  automaticContentDir: string;
  removable: boolean;
  onChange: (partial: Partial<SteamDepotConfig>) => void;
  onRemove: () => void;
}> = ({ depot, automaticContentDir, removable, onChange, onRemove }) => {
  const { t } = useI18n();

  const pickContentDir = async () => {
    const dir = await api.pickFolder(
      t("Selecionar pasta enviada neste depot", "Select the folder uploaded to this depot"),
      depot.contentRootOverride || automaticContentDir
    );
    if (dir) onChange({ contentRootOverride: dir });
  };

  return (
    <div className="flex flex-col gap-[12px] pt-[12px]">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
        <ForgeFieldLabel label={t("Conteúdo", "Content")}>
          <ForgeSelect
            aria-label={t("Conteúdo", "Content")}
            value={depot.sourceTarget}
            onChange={(e) =>
              onChange({ sourceTarget: e.target.value as SteamDepotConfig["sourceTarget"] })
            }
          >
            <option value="client">{t("Jogo", "Game")}</option>
            <option value="server">{t("Servidor dedicado", "Dedicated server")}</option>
            <option value="custom">{t("Pasta inteira da build", "Whole build folder")}</option>
          </ForgeSelect>
        </ForgeFieldLabel>
        <ForgeFieldLabel label={t("Script de instalação", "Install script")}>
          <ForgeTextField
            aria-label={t("Script de instalação", "Install script")}
            value={depot.installScript}
            onChange={(e) => onChange({ installScript: e.target.value })}
            placeholder={t("nenhum", "none")}
          />
        </ForgeFieldLabel>
      </div>
      <ForgeFieldLabel label={t("Pasta enviada", "Uploaded folder")}>
        <ForgeTextField
          aria-label={t("Pasta enviada", "Uploaded folder")}
          value={depot.contentRootOverride}
          onChange={(e) => onChange({ contentRootOverride: e.target.value })}
          placeholder={t("a pasta da build", "the build folder")}
          actionLabel={t("Procurar…", "Browse…")}
          onAction={() => void pickContentDir()}
        />
      </ForgeFieldLabel>
      <DepotFileRules
        mappings={depot.fileMappings}
        onChange={(fileMappings) => onChange({ fileMappings })}
      />
      <ForgeFieldLabel label={t("Arquivos ignorados", "Excluded files")}>
        <DraftTextField
          aria-label={t("Arquivos ignorados", "Excluded files")}
          value={depot.fileExclusions.join(", ")}
          onCommit={(raw) => onChange({ fileExclusions: parseList(raw) })}
          placeholder="*.pdb, *.sym"
        />
      </ForgeFieldLabel>
      {removable && (
        <div>
          <ForgeButton size="sm" variant="ghost" onClick={onRemove}>
            <Trash2 className="w-[14px] h-[14px]" />
            {t("Remover depot", "Remove depot")}
          </ForgeButton>
        </div>
      )}
    </div>
  );
};

const DepotRow: React.FC<{
  depot: SteamDepotConfig;
  suggestedId: string | null;
  automaticContentDir: string;
  removable: boolean;
  onChange: (partial: Partial<SteamDepotConfig>) => void;
  onRemove: () => void;
}> = ({ depot, suggestedId, automaticContentDir, removable, onChange, onRemove }) => {
  const { t } = useI18n();
  const motionTokens = useMotionTokens();
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const depotName = depot.depotId.trim() || depot.label;
  const canSuggest = suggestedId !== null && !depot.depotId.trim();

  return (
    <div className="rounded-[12px] border border-[var(--divider)] p-[10px]">
      <div className="flex flex-wrap items-center gap-[10px]">
        <div className="w-[170px] shrink-0">
          <ForgeTextField
            aria-label={t("ID do depot", "Depot ID")}
            inputMode="numeric"
            value={depot.depotId}
            onChange={(e) => onChange({ depotId: e.target.value.trim() })}
            placeholder={suggestedId ?? t("ID do depot", "Depot ID")}
            actionLabel={canSuggest ? t("Usar", "Use") : undefined}
            onAction={canSuggest ? () => onChange({ depotId: suggestedId }) : undefined}
          />
        </div>
        <div className="flex-1 min-w-[140px]">
          <ForgeTextField
            aria-label={t("Nome do depot", "Depot name")}
            value={depot.label}
            onChange={(e) => onChange({ label: e.target.value })}
            placeholder={t("Nome", "Name")}
          />
        </div>
        <div className="flex items-center gap-[6px] shrink-0 ml-auto">
          <ForgeSwitch
            ariaLabel={t(`Enviar o depot ${depotName}`, `Upload depot ${depotName}`)}
            checked={depot.enabled}
            onChange={(enabled) => onChange({ enabled })}
            showStateText={false}
          />
          <ForgeButton
            size="sm"
            variant="ghost"
            aria-expanded={open}
            aria-controls={open ? detailsId : undefined}
            aria-label={t("Opções do depot", "Depot options")}
            title={t("Opções do depot", "Depot options")}
            onClick={() => setOpen((prev) => !prev)}
          >
            <ChevronDown
              className={`w-[15px] h-[15px] transition-transform ${open ? "rotate-180" : ""}`}
            />
          </ForgeButton>
        </div>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={detailsId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={motionTokens.tabContent.transition}
            className="overflow-hidden"
          >
            <DepotDetails
              depot={depot}
              automaticContentDir={automaticContentDir}
              removable={removable}
              onChange={onChange}
              onRemove={onRemove}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export interface SteamDepotEditorProps {
  appId: string;
  depots: SteamDepotConfig[];
  /** Folder a depot uploads when it has none of its own. */
  automaticContentDir: string;
  onChange: (depots: SteamDepotConfig[]) => void;
}

export const SteamDepotEditor: React.FC<SteamDepotEditorProps> = ({
  appId,
  depots,
  automaticContentDir,
  onChange,
}) => {
  const { t } = useI18n();
  const [removing, setRemoving] = useState<SteamDepotConfig | null>(null);
  const suggestedId = suggestDepotId(appId);
  const suggestionTaken = depots.some((depot) => depot.depotId.trim() === suggestedId);

  const remove = (target: SteamDepotConfig) => {
    onChange(depots.filter((depot) => depot.id !== target.id));
    setRemoving(null);
  };

  return (
    <div className="flex flex-col gap-[8px]">
      {depots.map((depot) => (
        <DepotRow
          key={depot.id}
          depot={depot}
          suggestedId={suggestionTaken ? null : suggestedId}
          automaticContentDir={automaticContentDir}
          removable={depots.length > 1}
          onChange={(partial) =>
            onChange(depots.map((item) => (item.id === depot.id ? { ...item, ...partial } : item)))
          }
          onRemove={() => (depot.depotId.trim() ? setRemoving(depot) : remove(depot))}
        />
      ))}
      <div>
        <ForgeButton size="sm" onClick={() => onChange([...depots, createDepot(depots.length + 1)])}>
          <Plus className="w-[14px] h-[14px]" />
          {t("Adicionar depot", "Add depot")}
        </ForgeButton>
      </div>
      <ForgeConfirmDialog
        open={removing !== null}
        title={t("Remover depot?", "Remove depot?")}
        message={t(
          `O depot ${removing?.depotId ?? ""} deixa de ser enviado por este projeto. Nada muda no Steamworks.`,
          `This project stops uploading depot ${removing?.depotId ?? ""}. Nothing changes in Steamworks.`
        )}
        confirmLabel={t("Remover", "Remove")}
        cancelLabel={t("Cancelar", "Cancel")}
        onConfirm={() => removing && remove(removing)}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
};
