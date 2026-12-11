/**
 * Tolerant name resolution for `status:` / `assignee:` JQL-lite values (A14a).
 * Pure matching over already-scoped rows: users type display names, partial
 * names and loose punctuation (`status:"In Progress"`, `status:in-progress`,
 * `assignee:Ada`) instead of exact keys/full names, and every match still
 * resolves to the same closed id set — an unknown value matches nothing.
 */

export type StatusCandidate = { id: string; key: string; name: string; category: string };
export type AssigneeCandidate = { id: string; name: string; email: string };

const CATEGORIES = ["todo", "doing", "done"] as const;

/** Trim, collapse whitespace, lowercase. */
export function normalizeLoose(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Loose form ignoring spaces, dashes and underscores entirely (`in-progress` ≡ `In Progress`). */
function compact(value: string): string {
  return normalizeLoose(value).replace(/[\s_-]+/g, "");
}

export type StatusMatch = { statusIds: string[]; category?: (typeof CATEGORIES)[number] };

/**
 * Status display names and keys are interchangeable, case/punctuation aside;
 * a bare category name (`status:doing`) falls back to the category when no
 * status matches it directly.
 */
export function matchStatuses(value: string, statuses: readonly StatusCandidate[]): StatusMatch {
  const loose = normalizeLoose(value);
  const comp = compact(value);
  const statusIds = statuses
    .filter(
      (status) =>
        normalizeLoose(status.key) === loose ||
        normalizeLoose(status.name) === loose ||
        compact(status.key) === comp ||
        compact(status.name) === comp,
    )
    .map((status) => status.id);
  if (statusIds.length > 0) return { statusIds };
  if ((CATEGORIES as readonly string[]).includes(loose)) return { statusIds, category: loose as StatusMatch["category"] };
  return { statusIds };
}

/** `assignee:unassigned` (and friends) means "no assignee", not a person named Unassigned. */
export function isUnassignedQuery(value: string): boolean {
  const comp = compact(value);
  return comp === "unassigned" || comp === "none" || comp === "noone";
}

/**
 * People match by full name, by first or last name token, by exact email, or
 * by the email local part (`assignee:ada` for ada@example.test). Ambiguous
 * partial names match everyone it could mean — never a widened search beyond
 * the workspace members passed in.
 */
export function matchAssigneeIds(value: string, people: readonly AssigneeCandidate[]): string[] {
  const loose = normalizeLoose(value);
  if (!loose) return [];
  const matches = (person: AssigneeCandidate): boolean => {
    const email = person.email.trim().toLowerCase();
    if (loose.includes("@")) return email === loose;
    const name = normalizeLoose(person.name);
    if (name === loose) return true;
    const tokens = name.split(" ");
    if (tokens[0] === loose || tokens.at(-1) === loose) return true;
    return (email.split("@")[0] ?? "") === loose;
  };
  return people.filter(matches).map((person) => person.id);
}
