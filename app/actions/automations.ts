"use server";

import type { ActionResult } from "@/lib/action-result";
import { runCustomAction } from "@/lib/automations/custom-actions";
import { type DryRunResult, dryRunConditions } from "@/lib/automations/runs";
import {
  createRecurringRuleSchema,
  createRuleSchema,
  dryRunSchema,
  recurringRuleTargetSchema,
  ruleTargetSchema,
  runCustomActionSchema,
  updateRuleSchema,
} from "@/lib/automations/schemas";
import { createRecurringRule, createRule, deleteRule, type RecurringRuleView, type RuleView, updateRule } from "@/lib/automations/service";
import type { TicketDetail } from "@/lib/tickets/types";
import { getBySlugScoped } from "@/lib/workspaces/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

export async function createRuleAction(input: unknown): Promise<ActionResult<RuleView>> {
  return runAction(async () => {
    const data = createRuleSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const created = await createRule(ctx, workspace.id, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateRuleAction(input: unknown): Promise<ActionResult<RuleView>> {
  return runAction(async () => {
    const data = updateRuleSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const updated = await updateRule(ctx, workspace.id, data.id, {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.trigger !== undefined ? { trigger: data.trigger } : {}),
      ...(data.conditions !== undefined ? { conditions: data.conditions } : {}),
      ...(data.actions !== undefined ? { actions: data.actions } : {}),
      ...(data.enabled !== undefined ? { enabled: data.enabled } : {}),
      ...(data.projectId !== undefined ? { projectId: data.projectId } : {}),
      ...(data.actorId !== undefined ? { actorId: data.actorId } : {}),
    });
    refreshWorkspacePages();
    return updated;
  });
}

/** Create a recurring-ticket rule for a template (B4). */
export async function createRecurringRuleAction(input: unknown): Promise<ActionResult<RecurringRuleView>> {
  return runAction(async () => {
    const data = createRecurringRuleSchema.parse(input);
    const ctx = await requireCtx();
    const created = await createRecurringRule(ctx, data.workspaceId, data.projectKey, data.templateId, data.schedule);
    refreshWorkspacePages();
    return created;
  });
}

/** Pause/resume or delete a recurring rule (B4); deletion omits `enabled`. */
export async function recurringRuleAction(input: unknown): Promise<ActionResult<RuleView | { id: string }>> {
  return runAction(async () => {
    const data = recurringRuleTargetSchema.parse(input);
    const ctx = await requireCtx();
    if (data.enabled === undefined) {
      const removed = await deleteRule(ctx, data.workspaceId, data.ruleId);
      refreshWorkspacePages();
      return removed;
    }
    const updated = await updateRule(ctx, data.workspaceId, data.ruleId, { enabled: data.enabled });
    refreshWorkspacePages();
    return updated;
  });
}

/** Run a manual custom action against an ticket (D3); returns the fresh ticket. */
export async function runCustomActionAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = runCustomActionSchema.parse(input);
    const ctx = await requireCtx();
    const detail = await runCustomAction(ctx, data.workspaceId, data.key, data.ruleId);
    refreshWorkspacePages();
    return detail;
  });
}

/** Dry-run a condition set against current tickets without executing (A11b). */
export async function dryRunAction(input: unknown): Promise<ActionResult<DryRunResult>> {
  return runAction(async () => {
    const data = dryRunSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    return dryRunConditions(ctx, workspace.id, data.conditions, data.projectId ?? null);
  });
}

export async function deleteRuleAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = ruleTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    return deleteRule(ctx, workspace.id, data.id);
  });
}
