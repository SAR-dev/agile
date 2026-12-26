import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { automationRules } from "@/db/schema/api";
import { users } from "@/db/schema/identity";
import { memberships, workspaces } from "@/db/schema/workspaces";
import { logger } from "@/lib/logger";
import { type Ctx, effectiveProjectRole } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { now } from "@/lib/time";
import { type AutomationActionOutcome, recordAutomationRun } from "./record";

/**
 * Who a rule runs as: the chosen actor, else its creator. A rule whose actor
 * can no longer see where it runs is switched off with a reason.
 */
export const actorIdOf = (rule: { actorId?: string | null; createdBy: string }): string => rule.actorId ?? rule.createdBy;

export const ACTOR_PROBLEMS = {
  actor_left: "The person this rule runs as is no longer a member of the workspace",
  actor_deactivated: "The account this rule runs as is deactivated",
  actor_no_access: "The person this rule runs as cannot access the rule's project",
} as const;
export type ActorProblem = keyof typeof ACTOR_PROBLEMS;

/** Why this person cannot run a rule here, or null when they can. */
export async function actorProblem(workspaceId: string, userId: string, projectId: string | null): Promise<ActorProblem | null> {
  const [account] = await db
    .select({ deactivatedAt: users.deactivatedAt, systemRole: users.systemRole })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (account?.deactivatedAt) return "actor_deactivated";
  const [membership] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
    .limit(1);
  // A system admin is outside every workspace, even with a leftover membership row.
  if (!account || !membership || account.systemRole === "admin") return "actor_left";
  if (projectId && effectiveProjectRole(await loadCtxForUser(userId), { workspaceId, projectId }) === null) return "actor_no_access";
  return null;
}

type ActingRule = {
  id: string;
  name: string;
  workspaceId: string;
  createdBy: string;
  actorId?: string | null;
  projectId?: string | null;
};

export type ActorCheck = { ok: true; ctx: Ctx } | { ok: false; outcomes: AutomationActionOutcome[] };

/** Call before running a rule. Switches it off, and records why, when its actor lost access. */
export async function checkActor(
  rule: ActingRule,
  trigger: string,
  ticket: { id?: string; key?: string } | null = null,
): Promise<ActorCheck> {
  const [workspace] = await db
    .select({ archivedAt: workspaces.archivedAt })
    .from(workspaces)
    .where(eq(workspaces.id, rule.workspaceId))
    .limit(1);
  // An archived workspace pauses everyone; restoring it must find the rules still on.
  if (!workspace || workspace.archivedAt) return { ok: false, outcomes: [] };
  const userId = actorIdOf(rule);
  const reason = await actorProblem(rule.workspaceId, userId, rule.projectId ?? null);
  if (!reason) return { ok: true, ctx: await loadCtxForUser(userId) };
  const outcomes: AutomationActionOutcome[] = [{ type: "rule", ok: false, info: "disabled", reason, error: ACTOR_PROBLEMS[reason] }];
  const [disabled] = await db
    .update(automationRules)
    .set({ enabled: false, disabledReason: reason, updatedAt: now() })
    .where(and(eq(automationRules.id, rule.id), eq(automationRules.enabled, true)))
    .returning({ id: automationRules.id });
  // Only the run that switches the rule off is logged, so history is not flooded.
  if (disabled) {
    logger.warn({ ruleId: rule.id, workspaceId: rule.workspaceId, reason }, "automation rule disabled");
    await recordAutomationRun(rule.workspaceId, rule, trigger, ticket, outcomes);
  }
  return { ok: false, outcomes };
}
