/** User matching for the importer: email is the only trustworthy join key. */

export type SourceUser = {
  /** Stable id in the source system (Jira accountId, DC userkey, …). */
  externalId: string;
  displayName: string;
  emailAddress?: string;
};

export type ExistingUser = { id: string; email: string };

export type UserMatch =
  | { kind: "matched"; source: SourceUser; userId: string }
  | { kind: "missing-email"; source: SourceUser }
  | { kind: "unmatched"; source: SourceUser; email?: string };

export function normaliseEmail(email: string | undefined): string | null {
  const trimmed = email?.trim().toLowerCase();
  return trimmed ? trimmed : null;
}

/**
 * Matches source users to existing accounts by lower-cased email. Never matches
 * on display name: two people can share one, and deleted accounts reuse none.
 * Users without a visible email are reported, not guessed.
 */
export function matchUsers(sourceUsers: readonly SourceUser[], existing: readonly ExistingUser[]): UserMatch[] {
  const byEmail = new Map(existing.map((user) => [user.email.trim().toLowerCase(), user.id]));
  const seen = new Set<string>();
  const matches: UserMatch[] = [];
  for (const source of sourceUsers) {
    if (seen.has(source.externalId)) continue;
    seen.add(source.externalId);
    const email = normaliseEmail(source.emailAddress);
    if (!email) {
      matches.push({ kind: "missing-email", source });
      continue;
    }
    const userId = byEmail.get(email);
    matches.push(userId ? { kind: "matched", source, userId } : { kind: "unmatched", source, email });
  }
  return matches;
}

export type UserSummary = { total: number; matched: number; missingEmail: number; unmatched: number };

/** Summary used by the plan and the report. */
export function summariseMatches(matches: readonly UserMatch[]): UserSummary {
  return {
    total: matches.length,
    matched: matches.filter((match) => match.kind === "matched").length,
    missingEmail: matches.filter((match) => match.kind === "missing-email").length,
    unmatched: matches.filter((match) => match.kind === "unmatched").length,
  };
}
