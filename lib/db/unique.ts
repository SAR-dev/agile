/**
 * True when a Drizzle/pg error is a unique-constraint violation (23505).
 * Drizzle wraps the pg error in `cause`; pg-style errors carry `code`
 * directly. Used to map concurrent-duplicate races to the intended
 * validation errors instead of leaking a raw 500.
 */
export function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { code?: unknown; cause?: { code?: unknown } };
  return candidate.code === "23505" || candidate.cause?.code === "23505";
}

/** True for an exclusion-constraint violation (23P01), for example two bookings of one place overlapping. */
export function isExclusionViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { code?: unknown; cause?: { code?: unknown } };
  return candidate.code === "23P01" || candidate.cause?.code === "23P01";
}
