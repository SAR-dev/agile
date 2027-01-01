/**
 * Review status of a PR/MR: one state per reviewer, summarised for the link.
 * Client-safe and pure; providers describe changes as ops so that partial
 * payloads never wipe what earlier deliveries recorded.
 */
export type ReviewerState = "requested" | "approved" | "changes_requested";
export type ReviewSummary = "review_requested" | "approved" | "changes_requested";

export type ReviewOp =
  | { op: "set"; who: string; state: ReviewerState }
  /** Adds a review request unless this reviewer already has a state. */
  | { op: "request"; who: string }
  /** Forgets a reviewer; with `only`, just when they are in that state. */
  | { op: "clear"; who: string; only?: ReviewerState }
  | { op: "reset_approvals" };

export type Reviewers = Record<string, ReviewerState>;

export function applyReviewOps(current: Reviewers, ops: readonly ReviewOp[]): Reviewers {
  const next = new Map(Object.entries(current));
  for (const op of ops) {
    if (op.op === "set") next.set(op.who, op.state);
    else if (op.op === "request") {
      if (!next.has(op.who)) next.set(op.who, "requested");
    } else if (op.op === "clear") {
      if (!op.only || next.get(op.who) === op.only) next.delete(op.who);
    } else {
      for (const [who, state] of next) if (state === "approved") next.set(who, "requested");
    }
  }
  return Object.fromEntries(next);
}

/** Requested changes outrank approvals, which outrank pending requests. */
export function summarizeReview(reviewers: Reviewers): ReviewSummary | null {
  const states = new Set(Object.values(reviewers));
  if (states.has("changes_requested")) return "changes_requested";
  if (states.has("approved")) return "approved";
  return states.has("requested") ? "review_requested" : null;
}
