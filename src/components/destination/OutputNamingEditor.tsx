import React, { useId } from "react";
import { useTokenInsertion } from "../../hooks/useTokenInsertion";
import { useI18n } from "../../i18n";
import type { OutputConfig, OutputDateFormat, OutputPlatformFormat } from "../../types/models";
import {
  FOLDER_OUTPUT_TOKENS,
  validateOutputPattern,
  ZIP_OUTPUT_TOKENS,
  type PatternValidationIssue,
} from "../../utils/outputPattern";
import { DraftTextField } from "../DraftTextField";
import { ForgeTokenButton } from "../ForgeTokenButton";
import { ForgeFieldLabel, ForgeSelect, ForgeTextField } from "../ForgeUI";

type PatternKey = "organizationPattern" | "folderNamePattern" | "zipNamePattern";

const DATE_FORMATS: readonly { id: OutputDateFormat; example: string }[] = [
  { id: "dd_mm_yyyy", example: "09-12-2026" },
  { id: "yyyy_mm_dd", example: "2026-12-09" },
  { id: "dd_mm_yyyy_compact", example: "09122026" },
  { id: "yyyy_mm_dd_compact", example: "20261209" },
];

const PLATFORM_FORMATS: readonly { id: OutputPlatformFormat; example: string }[] = [
  { id: "unreal", example: "Win64 / Linux / Mac" },
  { id: "friendly", example: "PC / Linux / Mac" },
  { id: "os_name", example: "Windows / Linux / macOS" },
];

export const PatternIssue: React.FC<{ issue: PatternValidationIssue }> = ({ issue }) => {
  const { t } = useI18n();
  return (
    <p
      className={`m-0 text-[11.5px] leading-[15px] ${
        issue.severity === "error" ? "text-[var(--red)]" : "text-[var(--yellow)]"
      }`}
    >
      {t(issue.messagePt, issue.messageEn)}
    </p>
  );
};

export interface OutputNamingEditorProps {
  config: OutputConfig;
  /** Channels already used by any project, offered as suggestions. */
  knownChannels: string[];
  onAddChannel: (channel: string) => void;
  producesZip: boolean;
  keepsFolder: boolean;
  onPatch: (partial: Partial<OutputConfig>) => void;
}

/** Patterns that name the folders and the .zip. Clicking a key inserts it in the last field used. */
export const OutputNamingEditor: React.FC<OutputNamingEditorProps> = ({
  config,
  knownChannels,
  onAddChannel,
  producesZip,
  keepsFolder,
  onPatch,
}) => {
  const { t } = useI18n();
  const fields: readonly { key: PatternKey; label: string; kind: "folder" | "zip"; shown: boolean }[] = [
    {
      key: "organizationPattern",
      label: t("Subpastas (separe com /)", "Subfolders (split with /)"),
      kind: "folder",
      shown: Boolean(config.organizeBuilds),
    },
    {
      key: "folderNamePattern",
      label: keepsFolder
        ? t("Pasta da build", "Build folder")
        : t("Pasta dentro do .zip", "Folder inside the .zip"),
      kind: "folder",
      shown: true,
    },
    {
      key: "zipNamePattern",
      label: t("Nome do .zip", ".zip name"),
      kind: "zip",
      shown: producesZip,
    },
  ];
  const shownFields = fields.filter((field) => field.shown);
  const insertion = useTokenInsertion<PatternKey>(
    shownFields.map((field) => field.key),
    "folderNamePattern",
    (key) => config[key] ?? "",
    (key, value) => onPatch({ [key]: value })
  );
  const tokens =
    insertion.activeField === "zipNamePattern" ? ZIP_OUTPUT_TOKENS : FOLDER_OUTPUT_TOKENS;

  const channelListId = useId();

  return (
    <>
      {shownFields.map(({ key, label, kind }) => (
        <div key={key} className="flex flex-col gap-[6px]">
          <ForgeFieldLabel label={label}>
            <ForgeTextField
              aria-label={label}
              value={config[key] ?? ""}
              {...insertion.bind(key)}
              onChange={(e) => onPatch({ [key]: e.target.value })}
            />
          </ForgeFieldLabel>
          {validateOutputPattern(config[key] ?? "", kind).map((issue) => (
            <PatternIssue key={issue.messagePt} issue={issue} />
          ))}
        </div>
      ))}
      <div className="flex flex-wrap gap-[6px]">
        {tokens.map((item) => (
          <ForgeTokenButton
            key={item.token}
            token={item.token}
            title={`${t(item.descPt, item.descEn)} (${item.sample})`}
            onInsert={insertion.insert}
          />
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-[12px]">
        <ForgeFieldLabel label={t("Data", "Date")}>
          <ForgeSelect
            aria-label={t("Data", "Date")}
            value={config.dateFormat ?? "dd_mm_yyyy"}
            onChange={(e) => onPatch({ dateFormat: e.target.value as OutputDateFormat })}
          >
            {DATE_FORMATS.map(({ id, example }) => (
              <option key={id} value={id}>
                {example}
              </option>
            ))}
          </ForgeSelect>
        </ForgeFieldLabel>
        <ForgeFieldLabel label={t("Plataforma", "Platform")}>
          <ForgeSelect
            aria-label={t("Plataforma", "Platform")}
            value={config.platformFormat ?? "unreal"}
            onChange={(e) => onPatch({ platformFormat: e.target.value as OutputPlatformFormat })}
          >
            {PLATFORM_FORMATS.map(({ id, example }) => (
              <option key={id} value={id}>
                {example}
              </option>
            ))}
          </ForgeSelect>
        </ForgeFieldLabel>
        <ForgeFieldLabel label={t("Canal", "Channel")}>
          <DraftTextField
            aria-label={t("Canal", "Channel")}
            list={channelListId}
            value={config.channel ?? ""}
            onCommit={(raw) => {
              const channel = raw.trim().replace(/[\\/]/g, "-");
              onPatch({ channel });
              if (channel && !knownChannels.includes(channel)) onAddChannel(channel);
            }}
            placeholder={t("Nenhum", "None")}
          />
          <datalist id={channelListId}>
            {knownChannels.map((channel) => (
              <option key={channel} value={channel} />
            ))}
          </datalist>
        </ForgeFieldLabel>
      </div>
    </>
  );
};
