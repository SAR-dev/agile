/** Snapshot diffing for ticket sets (baselines/imports) and field-mapping completeness. Pure helpers. */

export interface DiffableTicket {
  id: string;
  title?: string;
  status?: string;
}

export interface TicketSetDiff {
  added: DiffableTicket[];
  removed: DiffableTicket[];
  changed: DiffableTicket[];
}

/** Added / removed / changed between two snapshots, keyed by id. Changed means title or status differs. */
export function diffTicketSets(before: readonly DiffableTicket[], after: readonly DiffableTicket[]): TicketSetDiff {
  const beforeById = new Map(before.map((ticket) => [ticket.id, ticket]));
  const afterById = new Map(after.map((ticket) => [ticket.id, ticket]));
  const added: DiffableTicket[] = [];
  const removed: DiffableTicket[] = [];
  const changed: DiffableTicket[] = [];
  for (const ticket of after) {
    const previous = beforeById.get(ticket.id);
    if (!previous) added.push(ticket);
    else if (previous.title !== ticket.title || previous.status !== ticket.status) changed.push(ticket);
  }
  for (const ticket of before) {
    if (!afterById.has(ticket.id)) removed.push(ticket);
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
