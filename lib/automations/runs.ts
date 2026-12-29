import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { automationRules, automationRuns } from "@/db/schema/api";
import { projects } from "@/db/schema/projects";
import { ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { listTickets } from "@/lib/tickets/read-model";
import { evaluableFromSummary } from "./engine";
import { EVENT_CONDITION_FIELDS, matchesConditions } from "./evaluate";
import { SCHEDULE_CONDITION_FIELD } from "./schedule";
import { managedProjectIds } from "./scope";
import { assertAutomationManager, normalizeConditions } from "./service";
import { conditionLeaves, isGroup } from "./tree";

/**
 * Automation run history + dry runs (A11b). Runs are recorded by the engine
 * (and the schedule scan) on every execution; dry runs evaluate conditions
 * against current ticket summaries without executing anything.
 */
export type AutomationRunView = {
  id: string;
  ruleName: string;
  trigger: string;
  ticketKey: string | null;
  status: string;
  detail: Record<string, unknown>;
  createdAt: string;
};

export async function listAutomationRuns(ctx: Ctx, workspaceId: string, limit = 50): Promise<AutomationRunView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const managed = await managedProjectIds(ctx, workspaceId);
  const visibleRules =
    managed === null
      ? undefined
      : db
          .select({ id: automationRules.id })
          .from(automationRules)
          .where(
            and(eq(automationRules.workspaceId, workspaceId), managed.length ? inArray(automationRules.projectId, managed) : sql`false`),
          );
  const rows = await db
    .select()
    .from(automationRuns)
    .where(and(eq(automationRuns.workspaceId, workspaceId), visibleRules ? inArray(automationRuns.ruleId, visibleRules) : undefined))
    .orderBy(desc(automationRuns.createdAt))
    .limit(Math.min(Math.max(limit, 1), 100));
  return rows.map((row) => ({
    id: row.id,
    ruleName: row.ruleName,
    trigger: row.trigger,
    ticketKey: row.ticketKey,
    status: row.status,
    detail: row.detail ?? {},
    createdAt: row.createdAt.toISOString(),
  }));
}

export type DryRunResult = {
  matched: number;
  total: number;
  sample: { key: string; title: string }[];
  skippedCustom: boolean;
  /** Conditions about the event (changed field, comment) were left out. */
  skippedEvent: boolean;
};

/**
 * Evaluates conditions against the first 200 workspace tickets (newest rank
 * window, like every list surface). Custom-field conditions cannot be
 * evaluated from summaries, so they read as unset and are flagged honestly.
 */
export async function dryRunConditions(
  ctx: Ctx,
  workspaceId: string,
  conditionsRaw: unknown,
  projectId: string | null = null,
): Promise<DryRunResult> {
  assertAutomationManager(ctx, workspaceId, projectId);
  const all = normalizeConditions(conditionsRaw);
  // There is no event to test against, so judge the ticket conditions alone.
  // A group with an event condition is left out whole: dropping one alternative would narrow it.
  // The schedule says when to run, not which tickets.
  const ticketOnly = all.filter((entry) => isGroup(entry) || entry.field !== SCHEDULE_CONDITION_FIELD);
  const conditions = ticketOnly.filter((entry) => !conditionLeaves([entry]).some((condition) => condition.field in EVENT_CONDITION_FIELDS));
  const [project] = projectId
    ? await db
        .select({ key: projects.key })
        .from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)))
        .limit(1)
    : [];
  if (projectId && !project) throw new ValidationError("Unknown project", { projectId: "invalid" });
  const summaries = await listTickets(ctx, workspaceId, project?.key, { limit: 200 });
  const matched = summaries.filter((ticket) => matchesConditions(evaluableFromSummary(ticket), conditions));
  return {
    matched: matched.length,
    total: summaries.length,
    sample: matched.slice(0, 10).map((ticket) => ({ key: ticket.key, title: ticket.title })),
    skippedEvent: conditions.length < ticketOnly.length,
    skippedCustom: conditionLeaves(conditions).some((condition) => condition.field.startsWith("custom:")),
  };
}
