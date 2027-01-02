/**
 * Ticket-key extraction from dev text (branch names, PR titles/bodies,
 * commit messages — G3). Pure and bounded: pasted logs can mention many
 * keys, so results are deduped in first-seen order and capped.
 */
export const TICKET_KEY_PATTERN = /\b[A-Z][A-Z0-9]{1,9}-\d+\b/g;
export const MAX_KEYS_PER_OBJECT = 10;

// Not `\b`: it treats "_" as part of a word, which would hide `ENG-42_fix`.
const BRANCH_KEY_PATTERN = /(?<![a-z0-9])[a-z][a-z0-9]{1,9}-\d+(?![a-z0-9])/gi;

/**
 * Keys in branch names. Tooling often lowercases branches (`eng-42-fix`), so
 * these match case-insensitively and are normalised to upper case. Titles,
 * bodies and commit messages stay strict to avoid prose like "utf-8".
 */
export function extractBranchKeys(names: readonly (string | null | undefined)[]): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    if (!name) continue;
    for (const match of name.matchAll(BRANCH_KEY_PATTERN)) {
      const key = match[0].toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(key);
      if (found.length >= MAX_KEYS_PER_OBJECT) return found;
    }
  }
  return found;
}

export function extractTicketKeys(texts: readonly (string | null | undefined)[]): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const text of texts) {
    if (!text) continue;
    for (const match of text.matchAll(TICKET_KEY_PATTERN)) {
      const key = match[0];
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(key);
      if (found.length >= MAX_KEYS_PER_OBJECT) return found;
    }
  }
  return found;
}
