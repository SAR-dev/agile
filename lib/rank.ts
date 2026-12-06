import { generateKeyBetween } from "fractional-indexing";

/** Insert a rank between two neighbours. `null` means start/end of the list. */
export function rankBetween(before: string | null, after: string | null): string {
  return generateKeyBetween(before, after);
}
