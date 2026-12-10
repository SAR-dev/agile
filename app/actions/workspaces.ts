"use server";

import type { ActionResult } from "@/lib/action-result";
import { assertCan } from "@/lib/permissions/can";
import { changeRoleSchema, leaveWorkspaceSchema, memberTargetSchema, updateWorkspaceSchema } from "@/lib/workspaces/schemas";
import * as service from "@/lib/workspaces/service";
import { getBySlugScoped } from "@/lib/workspaces/service";
import type { WorkspaceRow } from "@/lib/workspaces/types";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

export async function updateWorkspaceSettingsAction(input: unknown): Promise<ActionResult<WorkspaceRow>> {
  return runAction(async () => {
    const data = updateWorkspaceSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    assertCan(ctx, "workspace:manage", { workspaceId: workspace.id });
    const updated = await service.updateSettings(ctx, data.slug, { name: data.name, iconKey: data.iconKey });
    refreshWorkspacePages();
    return updated;
  });
}

export async function changeMemberRoleAction(input: unknown): Promise<ActionResult<{ userId: string; role: "owner" | "member" }>> {
  return runAction(async () => {
    const data = changeRoleSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    assertCan(ctx, "member:role", { workspaceId: workspace.id });
    const updated = await service.changeRole(ctx, data.slug, data.userId, data.role);
    refreshWorkspacePages();
    return { userId: updated.userId, role: updated.role };
  });
}

export async function leaveWorkspaceAction(input: unknown): Promise<ActionResult<{ workspaceId: string }>> {
  return runAction(async () => {
    const data = leaveWorkspaceSchema.parse(input);
    const ctx = await requireCtx();
    const left = await service.leaveWorkspace(ctx, data.slug);
    refreshWorkspacePages();
    return left;
  });
}

export async function removeMemberAction(input: unknown): Promise<ActionResult<{ userId: string }>> {
  return runAction(async () => {
    const data = memberTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    assertCan(ctx, "member:remove", { workspaceId: workspace.id });
    const removed = await service.removeMember(ctx, data.slug, data.userId);
    refreshWorkspacePages();
    return removed;
  });
}
