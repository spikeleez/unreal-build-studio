import { useCallback, useState } from "react";
import type { BuildSequence } from "../../types/models";

const STORAGE_PREFIX = "ubs_featured_sequence:";

function readFeatured(profileId: string): string | null {
  try {
    return window.localStorage.getItem(STORAGE_PREFIX + profileId);
  } catch {
    return null;
  }
}

function writeFeatured(profileId: string, sequenceId: string): void {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + profileId, sequenceId);
  } catch {
    // The choice is a convenience, so a full or blocked storage only forgets it.
  }
}

export interface FeaturedSequence {
  /** Null only when the project has no sequences. */
  featured: BuildSequence | null;
  feature: (sequenceId: string) => void;
}

/** The sequence that gets the button of the run bar: the last one used. Kept between launches. */
export function useFeaturedSequence(
  profileId: string,
  sequences: readonly BuildSequence[]
): FeaturedSequence {
  const [featuredId, setFeaturedId] = useState(() => readFeatured(profileId));

  const feature = useCallback(
    (sequenceId: string) => {
      writeFeatured(profileId, sequenceId);
      setFeaturedId(sequenceId);
    },
    [profileId]
  );

  const featured =
    sequences.find((sequence) => sequence.id === featuredId) ?? sequences[0] ?? null;
  return { featured, feature };
}
