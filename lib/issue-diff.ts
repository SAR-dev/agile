/** Snapshot diffing for issue sets (baselines/imports) and field-mapping completeness. Pure helpers. */

export interface DiffableIssue {
  id: string;
  title?: string;
  status?: string;
}

export interface IssueSetDiff {
  added: DiffableIssue[];
  removed: DiffableIssue[];
  changed: DiffableIssue[];
}

/** Added / removed / changed between two snapshots, keyed by id. Changed means title or status differs. */
export function diffIssueSets(before: readonly DiffableIssue[], after: readonly DiffableIssue[]): IssueSetDiff {
  const beforeById = new Map(before.map((issue) => [issue.id, issue]));
  const afterById = new Map(after.map((issue) => [issue.id, issue]));
  const added: DiffableIssue[] = [];
  const removed: DiffableIssue[] = [];
  const changed: DiffableIssue[] = [];
  for (const issue of after) {
    const previous = beforeById.get(issue.id);
    if (!previous) added.push(issue);
    else if (previous.title !== issue.title || previous.status !== issue.status) changed.push(issue);
  }
  for (const issue of before) {
    if (!afterById.has(issue.id)) removed.push(issue);
  }
  return { added, removed, changed };
}

export interface FieldMapping {
  id: string;
  target?: string;
}

/** Ids of source fields with no (or a blank) target mapping. */
export function unmappedMappings(mappings: readonly FieldMapping[]): string[] {
  return mappings.filter((mapping) => !mapping.target?.trim()).map((mapping) => mapping.id);
}
