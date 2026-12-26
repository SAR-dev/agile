"use server";

import type { ActionResult } from "@/lib/action-result";
import { assertCan } from "@/lib/permissions/can";
import { confirmWorkspaceIconUpload, requestWorkspaceIconUpload, setWorkspaceIcon } from "@/lib/workspaces/icon-service";
import {
  changeRoleSchema,
  confirmWorkspaceIconUploadSchema,
  createStatusSchema,
  createTypeSchema,
  leaveWorkspaceSchema,
  memberTargetSchema,
  reorderStatusesSchema,
  reorderTypesSchema,
  requestWorkspaceIconUploadSchema,
  searchMembersSchema,
  setTransitionsSchema,
  setWorkspaceIconSchema,
  statusTargetSchema,
  typeTargetSchema,
  updateStatusSchema,
  updateTypeSchema,
  updateWorkspaceSchema,
} from "@/lib/workspaces/schemas";
import * as service from "@/lib/workspaces/service";
import { getBySlugScoped } from "@/lib/workspaces/service";
import { archiveStatus, createStatus, reorderStatuses, restoreStatus, type StatusView, updateStatus } from "@/lib/workspaces/statuses";
import { archiveType, createType, reorderTypes, restoreType, type TicketTypeView, updateType } from "@/lib/workspaces/ticket-types";
import { type StatusTransitionView, setTransitions } from "@/lib/workspaces/transitions";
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

export async function searchMembersAction(input: unknown): Promise<ActionResult<{ id: string; name: string; avatarUrl: string | null }[]>> {
  return runAction(async () => {
    const data = searchMembersSchema.parse(input);
    const ctx = await requireCtx();
    return service.searchMembers(ctx, data.workspaceId, data.query);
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

export async function createTypeAction(input: unknown): Promise<ActionResult<TicketTypeView>> {
  return runAction(async () => {
    const data = createTypeSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const created = await createType(ctx, workspace.id, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateTypeAction(input: unknown): Promise<ActionResult<TicketTypeView>> {
  return runAction(async () => {
    const data = updateTypeSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const updated = await updateType(ctx, workspace.id, data.typeId, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function archiveTypeAction(input: unknown): Promise<ActionResult<TicketTypeView>> {
  return runAction(async () => {
    const data = typeTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const archived = await archiveType(ctx, workspace.id, data.typeId);
    refreshWorkspacePages();
    return archived;
  });
}

export async function restoreTypeAction(input: unknown): Promise<ActionResult<TicketTypeView>> {
  return runAction(async () => {
    const data = typeTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const restored = await restoreType(ctx, workspace.id, data.typeId);
    refreshWorkspacePages();
    return restored;
  });
}

export async function reorderTypesAction(input: unknown): Promise<ActionResult<TicketTypeView[]>> {
  return runAction(async () => {
    const data = reorderTypesSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const reordered = await reorderTypes(ctx, workspace.id, data.orderedIds);
    refreshWorkspacePages();
    return reordered;
  });
}

/** Replace one type's legal status transitions (D2). */
export async function setTransitionsAction(input: unknown): Promise<ActionResult<StatusTransitionView[]>> {
  return runAction(async () => {
    const data = setTransitionsSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const transitions = await setTransitions(ctx, workspace.id, data.typeId, data.transitions);
    refreshWorkspacePages();
    return transitions;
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

/** Owner-only workspace icon: a preset glyph, initials (null) or an uploaded image. */
export async function setWorkspaceIconAction(input: unknown): Promise<ActionResult<{ iconKey: string | null }>> {
  return runAction(async () => {
    const data = setWorkspaceIconSchema.parse(input);
    const ctx = await requireCtx();
    const result = await setWorkspaceIcon(ctx, data.workspaceId, data.preset);
    refreshWorkspacePages();
    return result;
  });
}

export async function requestWorkspaceIconUploadAction(
  input: unknown,
): Promise<ActionResult<{ storageKey: string; uploadUrl: string; contentType: string }>> {
  return runAction(async () => {
    const data = requestWorkspaceIconUploadSchema.parse(input);
    const ctx = await requireCtx();
    return requestWorkspaceIconUpload(ctx, data.workspaceId, { mimeType: data.mimeType, sizeBytes: data.sizeBytes });
  });
}

export async function confirmWorkspaceIconUploadAction(input: unknown): Promise<ActionResult<{ iconKey: string }>> {
  return runAction(async () => {
    const data = confirmWorkspaceIconUploadSchema.parse(input);
    const ctx = await requireCtx();
    const result = await confirmWorkspaceIconUpload(ctx, data.workspaceId, data.storageKey);
    refreshWorkspacePages();
    return result;
  });
}
