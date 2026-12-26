/**
 * Shared search-param coercion for the project list pages
 * (backlog/board/tickets): collapse `string | string[] | undefined` URL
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

/** A param record that keeps repeated params: one value stays a string, several become a list. */
export type ParamRecord = Record<string, string | string[]>;

/** Every non-empty value of a possibly repeated param. */
export function paramValues(value: string | string[] | null | undefined): string[] {
  return (Array.isArray(value) ? value : [value]).filter((item): item is string => Boolean(item));
}

/** Like `searchParamsToRecord`, but repeated params keep all their values. */
export function searchParamsKeepRepeated(
  query: Record<string, string | string[] | undefined>,
  exclude: readonly string[] = ["selected"],
): ParamRecord {
  const record: ParamRecord = {};
  for (const [name, value] of Object.entries(query)) {
    if (exclude.includes(name)) continue;
    const [first, ...rest] = paramValues(value);
    if (first) record[name] = rest.length > 0 ? [first, ...rest] : first;
  }
  return record;
}

/** First value of each param, for pages whose filters are single-choice. */
export function firstValues(params: ParamRecord): Record<string, string> {
  return searchParamsToRecord(params, []);
}

/** A query string that repeats a param once per value. */
export function toSearchParams(params: ParamRecord): URLSearchParams {
  return new URLSearchParams(Object.entries(params).flatMap(([name, value]) => paramValues(value).map((item) => [name, item])));
}
