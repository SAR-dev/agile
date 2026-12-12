/**
 * Issue-key extraction from dev text (branch names, PR titles/bodies,
 * commit messages — G3). Pure and bounded: pasted logs can mention many
 * keys, so results are deduped in first-seen order and capped.
 */
export const ISSUE_KEY_PATTERN = /\b[A-Z][A-Z0-9]{1,9}-\d+\b/g;
export const MAX_KEYS_PER_OBJECT = 10;

export function extractIssueKeys(texts: readonly (string | null | undefined)[]): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const text of texts) {
    if (!text) continue;
    for (const match of text.matchAll(ISSUE_KEY_PATTERN)) {
      const key = match[0];
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(key);
      if (found.length >= MAX_KEYS_PER_OBJECT) return found;
    }
  }
  return found;
}
