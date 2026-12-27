import type { Translate } from "../../app/types";
import { formatDurationSecs } from "../../utils/format";
import { describePipelineStage } from "../../utils/pipelineStages";

/** `Egg Smash: Compilando e empacotando, há 3m 20s.` */
export function describeRunningTask(
  projectName: string,
  stage: string | undefined,
  elapsedSecs: number,
  t: Translate
): string {
  const { label } = describePipelineStage(stage, t);
  const elapsed = formatDurationSecs(elapsedSecs);
  return t(`${projectName}: ${label}, há ${elapsed}.`, `${projectName}: ${label}, for ${elapsed}.`);
}
