"use server";

import type { ActionResult } from "@/lib/action-result";
import { createRuleSchema, ruleTargetSchema, updateRuleSchema } from "@/lib/automations/schemas";
import { createRule, deleteRule, type RuleView, updateRule } from "@/lib/automations/service";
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
    });
    refreshWorkspacePages();
    return updated;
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
