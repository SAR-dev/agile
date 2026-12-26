import { db } from "@/db/index";
import { automationRuns } from "@/db/schema/api";
import { logger } from "@/lib/logger";

/** Run-history rows (A11b). Kept apart from the engine so the actor checks can record without an import cycle. */

export type AutomationActionOutcome = {
  type: string;
  ok: boolean;
  error?: string;
  /** Set on steps that ran on a related ticket rather than the trigger ticket. */
  ticketKey?: string;
  /** What a block or the rule itself did. Unless it failed, such an entry is history, not an action of its own. */
  info?: "then" | "else" | "skipped" | "each" | "empty" | "limit" | "disabled";
  /** Tickets visited (`each`) or left out (`limit`). */
  count?: number;
  /** Why the rule was switched off (`disabled`). */
  reason?: string;
};

/** The entries that decide a run's status: actions, and anything that failed. */
export function countedSteps(outcomes: AutomationActionOutcome[]): AutomationActionOutcome[] {
  return outcomes.filter((outcome) => !outcome.info || !outcome.ok);
}

/** Persists one run-log row; never throws into the calling flow. */
export async function recordAutomationRun(
  workspaceId: string,
  rule: { id: string; name: string },
  trigger: string,
  ticket: { id?: string; key?: string } | null,
  outcomes: AutomationActionOutcome[],
): Promise<void> {
  try {
    const steps = countedSteps(outcomes);
    const succeeded = steps.filter((outcome) => outcome.ok).length;
    const status = succeeded === steps.length ? "succeeded" : succeeded === 0 ? "failed" : "partial";
    await db.insert(automationRuns).values({
      workspaceId,
      ruleId: rule.id,
      ruleName: rule.name,
      trigger,
      ticketId: ticket?.id ?? null,
      ticketKey: ticket?.key ?? null,
      status,
      detail: { actions: outcomes },
    });
  } catch (error) {
    logger.error({ err: error, ruleId: rule.id, workspaceId }, "automation run log write failed");
  }
}
