/** Client-safe view of the status transition rules (D2): which moves to offer. The server stays the authority. */
import { TRANSITION_REQUIRED_FIELDS, type TransitionRequiredField } from "./transition-required-fields";

export type TransitionRule = {
  typeKey: string;
  fromKey: string;
  toKey: string;
  /** Present when only the ticket's assignee or reporter may make this move, for this viewer. */
  limit?: { userId: string; assignee: boolean; reporter: boolean };
};

/** The people on a ticket that a `limit` is judged against. */
export type TransitionSubject = { assigneeId?: string | null; reporterId?: string | null };

/** A type without rules moves freely; staying in the same status is always fine. */
export function canMove(
  rules: readonly TransitionRule[],
  typeKey: string,
  fromKey: string,
  toKey: string,
  ticket: TransitionSubject = {},
): boolean {
  if (fromKey === toKey) return true;
  const own = rules.filter((rule) => rule.typeKey === typeKey);
  if (own.length === 0) return true;
  return own.some(
    ({ fromKey: from, toKey: to, limit }) =>
      from === fromKey &&
      to === toKey &&
      (!limit || (limit.assignee && ticket.assigneeId === limit.userId) || (limit.reporter && ticket.reporterId === limit.userId)),
  );
}

/** The required fields named by a refused move, or none for any other failure. */
export function missingTransitionFields(fields: Record<string, string> | undefined): TransitionRequiredField[] {
  if (fields?.status !== "transition_requires_fields") return [];
  return TRANSITION_REQUIRED_FIELDS.filter((field) => fields[field] === "required");
}
