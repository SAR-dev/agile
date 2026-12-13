import { generateKeyBetween } from "fractional-indexing";

/** Insert a rank between two neighbours. `null` means start/end of the list. */
export function rankBetween(before: string | null, after: string | null): string {
  return generateKeyBetween(before, after);
}

/**
 * Whether a client-supplied rank is a well-formed fractional order key.
 * generateKeyBetween validates its inputs (and throws on garbage), so a
 * successful generation past the end proves the key parses.
 */
export function isValidRank(rank: string): boolean {
  try {
    generateKeyBetween(rank, null);
    return true;
  } catch {
    return false;
  }
}
