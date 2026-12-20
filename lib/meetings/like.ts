/** Escapes `%`, `_` and `\\` so a search for "100%" matches the text, not everything. */
export const likePattern = (value: string): string => `%${value.replace(/[\\%_]/g, "\\$&")}%`;
