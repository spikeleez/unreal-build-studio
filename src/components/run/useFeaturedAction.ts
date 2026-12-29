import { useCallback, useState } from "react";

const STORAGE_PREFIX = "ubs_featured_action:";

function readFeatured(profileId: string): string | null {
  try {
    return window.localStorage.getItem(STORAGE_PREFIX + profileId);
  } catch {
    return null;
  }
}

function writeFeatured(profileId: string, actionId: string): void {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + profileId, actionId);
  } catch {
    // The choice is a convenience, so a full or blocked storage only forgets it.
  }
}

/** Id of the action on the run button: the last one used. Kept between launches. */
export function useFeaturedAction(profileId: string): [string | null, (actionId: string) => void] {
  const [featuredId, setFeaturedId] = useState(() => readFeatured(profileId));

  const feature = useCallback(
    (actionId: string) => {
      writeFeatured(profileId, actionId);
      setFeaturedId(actionId);
    },
    [profileId]
  );

  return [featuredId, feature];
}
