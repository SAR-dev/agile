/**
 * Shared search-param coercion for the project list pages
 * (backlog/board/issues): collapse `string | string[] | undefined` URL
 * params to a flat record, skipping the given keys.
 */

/** First value of a possibly repeated param, or null when absent/empty. */
export function firstParam(value: string | string[] | undefined): string | null {
  const text = Array.isArray(value) ? value[0] : value;
  return text ? text : null;
}

/** Flat record of params (first values only), excluding `exclude` keys. */
export function searchParamsToRecord(
  query: Record<string, string | string[] | undefined>,
  exclude: readonly string[] = ["selected"],
): Record<string, string> {
  const record: Record<string, string> = {};
  for (const [name, value] of Object.entries(query)) {
    if (exclude.includes(name)) continue;
    const text = firstParam(value);
    if (text) record[name] = text;
  }
  return record;
}
