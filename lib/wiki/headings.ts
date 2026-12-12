/**
 * Stable heading anchor ids for the wiki reading view (C4). Pure helpers so
 * the slug rules can be unit-tested without a DOM: unicode letters/numbers
 * are kept (Japanese headings stay readable), everything else collapses to a
 * single dash, and duplicates gain `-2`, `-3`, … suffixes.
 */

export function slugifyHeading(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

/** One unique anchor id per heading title, in order. Empty slugs fall back to `heading-<n>`. */
export function headingIdsForTitles(titles: readonly string[]): string[] {
  const used = new Set<string>();
  return titles.map((title, index) => {
    const base = slugifyHeading(title) || `heading-${index + 1}`;
    let id = base;
    let suffix = 2;
    while (used.has(id)) {
      id = `${base}-${suffix}`;
      suffix += 1;
    }
    used.add(id);
    return id;
  });
}
