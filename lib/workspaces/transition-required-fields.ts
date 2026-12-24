/** Ticket fields a status transition may require (D2); client-safe (no DB imports). */
export const TRANSITION_REQUIRED_FIELDS = ["title", "description", "assigneeId", "startDate", "dueDate", "estimate", "labels"] as const;
export type TransitionRequiredField = (typeof TRANSITION_REQUIRED_FIELDS)[number];
