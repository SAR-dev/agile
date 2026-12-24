import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { automationRules } from "@/db/schema/api";
import { checkActor } from "@/lib/automations/actor";
import { type AutomationActionOutcome, executeRuleActions, recordAutomationRun } from "@/lib/automations/engine";
import { type EvaluableTicket, matchesConditions } from "@/lib/automations/evaluate";
import { rulesForTicket } from "@/lib/automations/scope";
import type { AutomationAction } from "@/lib/automations/service";
import type { ConditionEntry } from "@/lib/automations/tree";
import { isRecord } from "@/lib/guards";
import { logger } from "@/lib/logger";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { getByKey } from "@/lib/tickets/read-model";
import { emitWebhookEvent } from "@/lib/webhooks/emit";

/**
 * Generic inbound webhook trigger (G9): `webhook.received` rules whose
 * conditions match flattened payload fields. Actions that need an ticket
 * (status, comment, assign, fields) run only when the payload's `ticketKey`
 * resolves inside the workspace; ticket-less deliveries can still re-emit
 * via `call_webhook`. Every execution lands in the run log.
 */
export type GenericPayload = {
  ticketKey: string | null;
  fields: Record<string, unknown>;
};

/** Flattens top-level scalar payload fields; nested objects are dropped (documented v1 scope). */
export function parseGenericPayload(payload: unknown): GenericPayload | null {
  if (!isRecord(payload)) return null;
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (value === null || ["string", "number", "boolean"].includes(typeof value)) fields[key] = value;
  }
  const ticketKey = typeof payload.ticketKey === "string" ? payload.ticketKey : null;
  return { ticketKey, fields };
}

function evaluableForPayload(fields: Record<string, unknown>): EvaluableTicket {
  return {
    status: "",
    category: "todo",
    type: "",
    priority: "medium",
    assigneeId: null,
    sprintId: null,
    releaseId: null,
    componentId: null,
    dueDate: null,
    labels: [],
    labelIds: [],
    custom: {},
    ...fields,
  } as EvaluableTicket;
}

export async function dispatchGenericWebhook(input: {
  workspaceId: string;
  actorUserId: string;
  payload: GenericPayload;
}): Promise<{ matched: number }> {
  const rules = await db
    .select()
    .from(automationRules)
    .where(
      and(
        eq(automationRules.workspaceId, input.workspaceId),
        eq(automationRules.trigger, "webhook.received"),
        eq(automationRules.enabled, true),
      ),
    );
  if (rules.length === 0) return { matched: 0 };
  const evaluable = evaluableForPayload(input.payload.fields);
  const matched = rules.filter((rule) => matchesConditions(evaluable, rule.conditions as ConditionEntry[]));
  if (matched.length === 0) return { matched: 0 };

  let detail = null as Awaited<ReturnType<typeof getByKey>> | null;
  if (input.payload.ticketKey) {
    try {
      const ctx = await loadCtxForUser(input.actorUserId);
      if (ctx.memberships.has(input.workspaceId)) {
        detail = await getByKey(ctx, input.workspaceId, input.payload.ticketKey).catch(() => null);
      }
    } catch (error) {
      logger.error({ err: error, workspaceId: input.workspaceId }, "generic webhook ticket resolution failed");
    }
  }

  // Without an ticket there is no project, so project rules stay out.
  const inScope = detail ? await rulesForTicket(input.workspaceId, detail, matched) : matched.filter((rule) => !rule.projectId);
  for (const rule of inScope) {
    const actions = rule.actions as AutomationAction[];
    if (detail) {
      await executeRuleActions(input.workspaceId, rule, detail, "webhook.received", { facts: input.payload.fields });
      continue;
    }
    if (input.payload.ticketKey) {
      logger.error(
        { workspaceId: input.workspaceId, ticketKey: input.payload.ticketKey },
        "generic webhook ticketKey did not resolve; re-emit actions only",
      );
    }
    if (!(await checkActor(rule, "webhook.received")).ok) continue;
    const outcomes: AutomationActionOutcome[] = [];
    for (const action of actions) {
      if (action.type !== "call_webhook") {
        outcomes.push({ type: action.type, ok: false, error: "requires an ticket" });
        continue;
      }
      try {
        const extra =
          action.payload && typeof action.payload === "object" && !Array.isArray(action.payload)
            ? (action.payload as Record<string, unknown>)
            : {};
        await emitWebhookEvent(input.workspaceId, String(action.event ?? "webhook.received"), {
          ruleId: rule.id,
          ruleName: rule.name,
          ...input.payload.fields,
          ...extra,
        });
        outcomes.push({ type: action.type, ok: true });
      } catch (error) {
        outcomes.push({ type: action.type, ok: false, error: error instanceof Error ? error.message.slice(0, 200) : "failed" });
      }
    }
    await recordAutomationRun(input.workspaceId, rule, "webhook.received", null, outcomes);
  }
  return { matched: inScope.length };
}
