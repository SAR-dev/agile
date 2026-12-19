/**
 * Page label rules (Phase 3). Pure and client-safe: the schema, the service
 * and the label input all share one normalization, so "  Release  Notes " and
 * "release notes" are the same label everywhere.
 */

export const MAX_PAGE_LABELS = 20;
export const MAX_LABEL_LENGTH = 50;

/** Control and bidi override characters have no place in a label. */
const FORBIDDEN = /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u;

/** Trim, collapse inner whitespace to one space, lowercase. */
export function normalizeLabel(raw: string): string {
  return raw.replace(/\s+/gu, " ").trim().toLowerCase();
}

/** `null` when the (normalized) label is acceptable, otherwise why not. */
export function labelProblem(label: string): "empty" | "tooLong" | "invalid" | null {
  if (label.length === 0) return "empty";
  if (label.length > MAX_LABEL_LENGTH) return "tooLong";
  if (FORBIDDEN.test(label)) return "invalid";
  return null;
}
