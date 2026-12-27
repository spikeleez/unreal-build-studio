import type { VersionChoice } from "../../types/versions";

/** Version picked for the next build of each project. It lasts until that build starts. */
const choices = new Map<string, VersionChoice>();
const listeners = new Set<() => void>();

export function subscribeVersionChoice(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Null builds the next version. */
export function getVersionChoice(profileId: string): VersionChoice | null {
  return choices.get(profileId) ?? null;
}

export function setVersionChoice(profileId: string, choice: VersionChoice): void {
  choices.set(profileId, choice);
  listeners.forEach((listener) => listener());
}

export function resetVersionChoice(profileId: string): void {
  if (choices.delete(profileId)) listeners.forEach((listener) => listener());
}
