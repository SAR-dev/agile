import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { automationRules } from "@/db/schema/api";
import { type AutomationActionOutcome, executeRuleActions, recordAutomationRun } from "@/lib/automations/engine";
import { type Condition, type EvaluableIssue, matchesConditions } from "@/lib/automations/evaluate";
import type { AutomationAction } from "@/lib/automations/service";
import { getByKey } from "@/lib/issues/read-model";
import { logger } from "@/lib/logger";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { emitWebhookEvent } from "@/lib/webhooks/emit";

/**
 * Generic inbound webhook trigger (G9): `webhook.received` rules whose
 * conditions match flattened payload fields. Actions that need an issue
 * (status, comment, assign, fields) run only when the payload's `issueKey`
 * resolves inside the workspace; issue-less deliveries can still re-emit
 * via `call_webhook`. Every execution lands in the run log.
 */
export type GenericPayload = {
  issueKey: string | null;
  fields: Record<string, unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Flattens top-level scalar payload fields; nested objects are dropped (documented v1 scope). */
export function parseGenericPayload(payload: unknown): GenericPayload | null {
  if (!isRecord(payload)) return null;
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (value === null || ["string", "number", "boolean"].includes(typeof value)) fields[key] = value;
  }
  const issueKey = typeof payload.issueKey === "string" ? payload.issueKey : null;
  return { issueKey, fields };
}

function evaluableForPayload(fields: Record<string, unknown>): EvaluableIssue {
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
  } as EvaluableIssue;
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
  const matched = rules.filter((rule) => matchesConditions(evaluable, rule.conditions as Condition[]));
  if (matched.length === 0) return { matched: 0 };

  let detail = null as Awaited<ReturnType<typeof getByKey>> | null;
  if (input.payload.issueKey) {
    try {
      const ctx = await loadCtxForUser(input.actorUserId);
      if (ctx.memberships.has(input.workspaceId)) {
        detail = await getByKey(ctx, input.workspaceId, input.payload.issueKey).catch(() => null);
      }
    } catch (error) {
      logger.error({ err: error, workspaceId: input.workspaceId }, "generic webhook issue resolution failed");
    }
  }

  for (const rule of matched) {
    const actions = rule.actions as AutomationAction[];
    if (detail) {
      await executeRuleActions(input.workspaceId, rule, detail, "webhook.received");
      continue;
    }
    if (input.payload.issueKey) {
      logger.error(
        { workspaceId: input.workspaceId, issueKey: input.payload.issueKey },
        "generic webhook issueKey did not resolve; re-emit actions only",
      );
    }
    const outcomes: AutomationActionOutcome[] = [];
    for (const action of actions) {
      if (action.type !== "call_webhook") {
        outcomes.push({ type: action.type, ok: false, error: "requires an issue" });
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
  return { matched: matched.length };
}
