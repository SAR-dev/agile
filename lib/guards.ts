/** Shared runtime type guards for untrusted payloads. */

/** True for plain JSON-style objects (not arrays, not null). */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
