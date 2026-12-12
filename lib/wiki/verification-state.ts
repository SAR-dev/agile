/** Verification freshness for wiki pages (C1): pure, client-safe mirroring of the badge states. */
export type VerificationState = "verified" | "review-due" | "stale" | "unverified";

/** Default days until a freshly verified page is due for review again. */
export const REVIEW_INTERVAL_DAYS = 90;
/** A never-verified page untouched this long reads as stale (the C2 radar uses the same window). */
export const STALE_AFTER_DAYS = 90;

function isoDay(value: Date | string): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
}

/**
 * Badge state for a page: verified (checked, review not yet due), review-due
 * (verified but the due date passed), stale (never verified and untouched for
 * 90+ days), or unverified (never verified, recently touched).
 */
export function verificationStateFor(
  page: { verifiedAt: Date | string | null; reviewDueOn: string | null; updatedAt: Date | string },
  today = new Date(),
): VerificationState {
  const todayStr = isoDay(today);
  if (page.verifiedAt) {
    return page.reviewDueOn && page.reviewDueOn < todayStr ? "review-due" : "verified";
  }
  const staleBefore = new Date(today.getTime() - STALE_AFTER_DAYS * 86_400_000);
  return isoDay(page.updatedAt) <= isoDay(staleBefore) ? "stale" : "unverified";
}

/** The review-due date a fresh verification gets by default (ISO day). */
export function nextReviewDueOn(from = new Date(), days = REVIEW_INTERVAL_DAYS): string {
  return new Date(from.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}
