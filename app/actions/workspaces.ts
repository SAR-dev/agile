"use server";

import type { ActionResult } from "@/lib/action-result";
import { assertCan } from "@/lib/permissions/can";
import {
  changeRoleSchema,
  createStatusSchema,
  leaveWorkspaceSchema,
  memberTargetSchema,
  reorderStatusesSchema,
  statusTargetSchema,
  updateStatusSchema,
  updateWorkspaceSchema,
} from "@/lib/workspaces/schemas";
import * as service from "@/lib/workspaces/service";
import { getBySlugScoped } from "@/lib/workspaces/service";
import { archiveStatus, createStatus, reorderStatuses, restoreStatus, type StatusView, updateStatus } from "@/lib/workspaces/statuses";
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

export async function createStatusAction(input: unknown): Promise<ActionResult<StatusView>> {
  return runAction(async () => {
    const data = createStatusSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const created = await createStatus(ctx, workspace.id, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateStatusAction(input: unknown): Promise<ActionResult<StatusView>> {
  return runAction(async () => {
    const data = updateStatusSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const updated = await updateStatus(ctx, workspace.id, data.statusId, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function archiveStatusAction(input: unknown): Promise<ActionResult<StatusView>> {
  return runAction(async () => {
    const data = statusTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const archived = await archiveStatus(ctx, workspace.id, data.statusId);
    refreshWorkspacePages();
    return archived;
  });
}

export async function restoreStatusAction(input: unknown): Promise<ActionResult<StatusView>> {
  return runAction(async () => {
    const data = statusTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const restored = await restoreStatus(ctx, workspace.id, data.statusId);
    refreshWorkspacePages();
    return restored;
  });
}

export async function reorderStatusesAction(input: unknown): Promise<ActionResult<StatusView[]>> {
  return runAction(async () => {
    const data = reorderStatusesSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const reordered = await reorderStatuses(ctx, workspace.id, data.orderedIds);
    refreshWorkspacePages();
    return reordered;
  });
}
