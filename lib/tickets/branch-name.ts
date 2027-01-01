/**
 * Branch command for the G5 "create branch" button:
 * `git checkout -b <user>/<KEY>-<slug>`. Pure helpers so the naming rules are
 * unit-testable without the UI.
 */

/** Lowercase ASCII slug: accents fold to their base letter, everything else becomes a hyphen. */
export function slugifyBranchPart(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

function truncateSlug(slug: string, maxLength: number): string {
  if (slug.length <= maxLength) return slug;
  const cut = slug.slice(0, maxLength);
  const lastHyphen = cut.lastIndexOf("-");
  return (lastHyphen > 0 ? cut.slice(0, lastHyphen) : cut).replace(/-+$/g, "");
}

/**
 * The `<user>` segment: the slugified full name, falling back to the email
 * local part. Empty when neither yields anything (callers then omit the segment).
 */
export function branchUserSegment(person: { name?: string | null; email?: string | null } | null | undefined): string {
  const fromName = person?.name ? truncateSlug(slugifyBranchPart(person.name), 24) : "";
  if (fromName) return fromName;
  const local = person?.email?.split("@")[0] ?? "";
  return truncateSlug(slugifyBranchPart(local), 24);
}

/** The branch name itself (`<user>/<KEY>-<slug>`); titles with no ASCII slug fall back to the bare ticket key. */
export function branchNameFor(
  person: { name?: string | null; email?: string | null } | null | undefined,
  ticketKey: string,
  title: string,
): string {
  const slug = truncateSlug(slugifyBranchPart(title), 48);
  const keySegment = slug ? `${ticketKey}-${slug}` : ticketKey;
  const user = branchUserSegment(person);
  return user ? `${user}/${keySegment}` : keySegment;
}

/** Full clipboard command. */
export function createBranchCommand(
  person: { name?: string | null; email?: string | null } | null | undefined,
  ticketKey: string,
  title: string,
): string {
  return `git checkout -b ${branchNameFor(person, ticketKey, title)}`;
}
