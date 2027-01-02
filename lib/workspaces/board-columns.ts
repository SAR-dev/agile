/**
 * The board's columns: the statuses the project's workflows use, plus any that
 * still holds a loaded ticket, so no card is ever left without a column.
 */
export function boardColumns<T extends { id: string; key: string }>(
  statuses: readonly T[],
  workflowStatusIds: readonly string[],
  tickets: readonly { status: string }[],
): T[] {
  // No workflow answer (nothing seeded yet): show every status rather than none.
  if (workflowStatusIds.length === 0) return [...statuses];
  const byId = new Map(statuses.map((status) => [status.id, status]));
  const columns = workflowStatusIds.flatMap((id) => byId.get(id) ?? []);
  const shown = new Set(columns.map((status) => status.id));
  const held = new Set(tickets.map((ticket) => ticket.status));
  statuses.forEach((status, index) => {
    if (shown.has(status.id) || !held.has(status.key)) return;
    // Beside its neighbour in the workspace order.
    const before = statuses.slice(0, index).findLast((other) => shown.has(other.id));
    columns.splice(before ? columns.indexOf(before) + 1 : 0, 0, status);
    shown.add(status.id);
  });
  return columns;
}
