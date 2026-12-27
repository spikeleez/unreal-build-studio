import type { UnrealBuildConfig } from "../../types/models";
import { buildSteamRecommendedUnrealConfig } from "../../utils/format";

type BooleanKey<T> = { [K in keyof T]-?: T[K] extends boolean ? K : never }[keyof T];

export interface UnrealFlag {
  key: BooleanKey<UnrealBuildConfig>;
  /** Argument passed to UAT, shown as the hint of the option. */
  argument: string;
  label: { pt: string; en: string };
  /** Shown instead of the argument while the option is on. */
  warning?: { pt: string; en: string };
}

export interface UnrealFlagGroup {
  id: "package" | "cook" | "compile";
  title: { pt: string; en: string };
  flags: readonly UnrealFlag[];
}

export const UNREAL_FLAG_GROUPS: readonly UnrealFlagGroup[] = [
  {
    id: "package",
    title: { pt: "Pacote", en: "Package" },
    flags: [
      { key: "pak", argument: "-pak", label: { pt: "Juntar o conteúdo em .pak", en: "Pack content into .pak" } },
      { key: "iostore", argument: "-iostore", label: { pt: "Usar IoStore", en: "Use IoStore" } },
      { key: "compressed", argument: "-compressed", label: { pt: "Comprimir o pacote", en: "Compress the package" } },
      { key: "distribution", argument: "-distribution", label: { pt: "Marcar como distribuição", en: "Mark as distribution" } },
      { key: "prereqs", argument: "-prereqs", label: { pt: "Incluir pré-requisitos do Windows", en: "Include Windows prerequisites" } },
      { key: "crashReporter", argument: "-CrashReporter", label: { pt: "Incluir o Crash Reporter", en: "Include the Crash Reporter" } },
      { key: "noDebugInfo", argument: "-nodebuginfo", label: { pt: "Deixar os símbolos de debug de fora", en: "Leave debug symbols out" } },
      { key: "separateDebugInfo", argument: "-separatedebuginfo", label: { pt: "Guardar os símbolos em outra pasta", en: "Keep symbols in another folder" } },
      { key: "mapFile", argument: "-MapFile", label: { pt: "Gerar arquivo .map do linker", en: "Generate the linker .map file" } },
      { key: "makeBinaryConfig", argument: "-makebinaryconfig", label: { pt: "Config em binário", en: "Binary config" } },
      { key: "noBootstrapExe", argument: "-NoBootstrapExe", label: { pt: "Sem o .exe da raiz", en: "Skip the root .exe" } },
    ],
  },
  {
    id: "cook",
    title: { pt: "Cook", en: "Cook" },
    flags: [
      { key: "incrementalCook", argument: "-cookincremental", label: { pt: "Aproveitar o cook anterior", en: "Reuse the previous cook" } },
      { key: "fastCook", argument: "-FastCook", label: { pt: "Cook rápido", en: "Fast cook" } },
      { key: "zenStore", argument: "-zenstore", label: { pt: "Usar Zen Storage", en: "Use Zen Storage" } },
      { key: "iterativeDeploy", argument: "-iterativedeploy", label: { pt: "Enviar só o que mudou", en: "Deploy only what changed" } },
      { key: "noCleanStage", argument: "-nocleanstage", label: { pt: "Não limpar a pasta de staging", en: "Keep the staging folder" } },
      { key: "cookPartialGc", argument: "-CookPartialgc", label: { pt: "Liberar memória aos poucos", en: "Free memory gradually" } },
      {
        key: "skipCookingEditorContent",
        argument: "-SkipCookingEditorContent",
        label: { pt: "Pular o conteúdo do editor", en: "Skip editor content" },
        warning: {
          pt: "O cook falha se algum Blueprint, Widget ou plugin usar assets de /Engine/Editor.",
          en: "The cook fails if a Blueprint, Widget or plugin uses /Engine/Editor assets.",
        },
      },
      {
        key: "ignoreCookErrors",
        argument: "-IgnoreCookErrors",
        label: { pt: "Ignorar erros de cook", en: "Ignore cook errors" },
        warning: {
          pt: "A build termina mesmo com assets faltando.",
          en: "The build finishes even with missing assets.",
        },
      },
      { key: "ignoreLightMapErrors", argument: "-IgnoreLightMapErrors", label: { pt: "Ignorar erros de lightmap", en: "Ignore lightmap errors" } },
    ],
  },
  {
    id: "compile",
    title: { pt: "Etapas e compilação", en: "Stages and compilation" },
    flags: [
      { key: "stepBuild", argument: "-build", label: { pt: "Compilar", en: "Compile" } },
      { key: "stepCook", argument: "-cook", label: { pt: "Fazer o cook", en: "Cook" } },
      { key: "stepStage", argument: "-stage", label: { pt: "Montar a pasta do jogo", en: "Stage" } },
      { key: "stepPackage", argument: "-package", label: { pt: "Empacotar", en: "Package" } },
      { key: "stepArchive", argument: "-archive", label: { pt: "Copiar para o destino", en: "Archive to the destination" } },
      { key: "clean", argument: "-clean", label: { pt: "Compilar do zero", en: "Clean build" } },
      { key: "noxge", argument: "-noxge", label: { pt: "Não usar IncrediBuild", en: "Do not use IncrediBuild" } },
      { key: "unattended", argument: "-unattended", label: { pt: "Nunca parar para perguntar", en: "Never stop to ask" } },
      { key: "utf8Output", argument: "-utf8output", label: { pt: "Log em UTF-8", en: "UTF-8 log" } },
    ],
  },
];

/** How many options of the group differ from the recommended set. */
export function countCustomFlags(config: UnrealBuildConfig, group: UnrealFlagGroup): number {
  const recommended = buildSteamRecommendedUnrealConfig(config);
  return group.flags.filter(({ key }) => config[key] !== recommended[key]).length;
}
