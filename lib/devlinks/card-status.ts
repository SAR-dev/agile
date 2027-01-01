/**
 * The one PR/MR status a board card shows when a ticket has several.
 * Client-safe and pure.
 */
export type CardGitStatus = {
  kind: "pr" | "mr";
  state: "open" | "draft" | "merged";
  alert: "checks_failed" | "changes_requested" | null;
};

type Row = { ticketId: string; kind: string; state: string; checks: string | null; review: string | null };

function statusOf(row: Row): CardGitStatus | null {
  if ((row.kind !== "pr" && row.kind !== "mr") || (row.state !== "open" && row.state !== "draft" && row.state !== "merged")) return null;
  // Failed checks and requested changes only matter while the PR can still be fixed.
  const live = row.state !== "merged";
  const alert = !live ? null : row.checks === "failed" ? "checks_failed" : row.review === "changes_requested" ? "changes_requested" : null;
  return { kind: row.kind, state: row.state, alert };
}

/** Lower wins: failed checks, changes requested, open, draft, merged. */
function rankOf({ alert, state }: CardGitStatus): number {
  const byState = { open: 0, draft: 1, merged: 2 }[state];
  if (alert === "checks_failed") return byState;
  if (alert === "changes_requested") return 10 + byState;
  return 20 + byState;
}

export function cardStatusByTicket(rows: readonly Row[]): Map<string, CardGitStatus> {
  const best = new Map<string, CardGitStatus>();
  for (const row of rows) {
    const status = statusOf(row);
    if (!status) continue;
    const current = best.get(row.ticketId);
    if (!current || rankOf(status) < rankOf(current)) best.set(row.ticketId, status);
  }
  return best;
}
