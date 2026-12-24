/**
 * The backlog's sections seen as board columns, so both pages share the
 * placement maths in ./pending-moves. A section is a sprint id or "backlog".
 */
export const BACKLOG_SECTION = "backlog";

export const sectionOf = (sprintId: string | null): string => sprintId ?? BACKLOG_SECTION;

export const sprintOf = (section: string): string | null => (section === BACKLOG_SECTION ? null : section);

type Row = { id: string; sprintId: string | null; rank: string | null; updatedAt: string };

export function toCard({ id, sprintId, rank, updatedAt }: Row) {
  return { id, status: sectionOf(sprintId), rank, updatedAt };
}
