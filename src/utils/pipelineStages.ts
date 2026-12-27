import type { Translate } from "../app/types";

export type PipelineStageKind = "prepare" | "git" | "unreal" | "zip" | "copy" | "cloud" | "steam";

interface StageInfo {
  kind: PipelineStageKind;
  pt: string;
  en: string;
}

/** Stage names sent by `pipeline.rs`, with the text shown for each one. */
const STAGES: Readonly<Record<string, StageInfo>> = {
  "Preparar Build": { kind: "prepare", pt: "Preparando a build", en: "Preparing the build" },
  "Git Sync": { kind: "git", pt: "Atualizando o repositório", en: "Updating the repository" },
  "Generate Project Files": {
    kind: "unreal",
    pt: "Gerando arquivos do projeto",
    en: "Generating project files",
  },
  "Compile C++": { kind: "unreal", pt: "Compilando C++", en: "Compiling C++" },
  "Unreal Build": { kind: "unreal", pt: "Compilando e empacotando", en: "Building and packaging" },
  "Compactação ZIP": { kind: "zip", pt: "Compactando", en: "Compressing" },
  Destinos: { kind: "copy", pt: "Copiando para os destinos", en: "Copying to destinations" },
  "Upload Nuvem": { kind: "cloud", pt: "Enviando para o Drive", en: "Uploading to Drive" },
  "Steam Auth": { kind: "steam", pt: "Conectando a conta Steam", en: "Connecting the Steam account" },
  "Steam Upload": { kind: "steam", pt: "Enviando para a Steam", en: "Uploading to Steam" },
};

export function describePipelineStage(
  stage: string | undefined,
  t: Translate
): { kind: PipelineStageKind; label: string } {
  const info = stage ? STAGES[stage] : undefined;
  if (info) return { kind: info.kind, label: t(info.pt, info.en) };
  return { kind: "prepare", label: stage || t("Preparando", "Preparing") };
}
