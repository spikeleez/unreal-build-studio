/** `Lost Beacon`, `LostBeacon` and `lost_beacon` are all `LB`; a single word gives its first two letters. */
export function getProjectInitials(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const initials = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "UE").slice(0, 2);
  return initials.toUpperCase();
}
