"use server";

import type { ActionResult } from "@/lib/action-result";
import { announcementSchema, announcementToggleSchema, archiveWorkspaceSchema, quotaSchema, targetUserSchema } from "@/lib/admin/schemas";
import * as service from "@/lib/admin/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

export async function adminSetUserActiveAction(input: unknown): Promise<ActionResult<{ userId: string; active: boolean }>> {
  return runAction(async () => {
    const data = targetUserSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.setUserActive(ctx, data.userId, data.active ?? true);
    refreshWorkspacePages();
    return result;
  });
}

export async function adminRevokeSessionsAction(input: unknown): Promise<ActionResult<{ userId: string; count: number }>> {
  return runAction(async () => {
    const data = targetUserSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.revokeUserSessions(ctx, data.userId);
    refreshWorkspacePages();
    return result;
  });
}

export async function adminResetTotpAction(input: unknown): Promise<ActionResult<{ userId: string }>> {
  return runAction(async () => {
    const data = targetUserSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.resetUserTotp(ctx, data.userId);
    refreshWorkspacePages();
    return result;
  });
}

export async function adminSetWorkspaceArchivedAction(
  input: unknown,
): Promise<ActionResult<{ id: string; slug: string; archived: boolean }>> {
  return runAction(async () => {
    const data = archiveWorkspaceSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.setWorkspaceArchived(ctx, data.slug, data.archived);
    refreshWorkspacePages();
    return result;
  });
}

export async function adminSetWorkspaceQuotaAction(
  input: unknown,
): Promise<ActionResult<{ id: string; slug: string; quotaBytes: number | null }>> {
  return runAction(async () => {
    const data = quotaSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.setWorkspaceQuota(ctx, data.slug, data.quotaBytes);
    refreshWorkspacePages();
    return result;
  });
}

export async function adminCreateAnnouncementAction(input: unknown) {
  return runAction(async () => {
    const data = announcementSchema.parse(input);
    const ctx = await requireCtx();
    const row = await service.createAnnouncement(ctx, data);
    refreshWorkspacePages();
    return row;
  });
}

export async function adminSetAnnouncementActiveAction(input: unknown): Promise<ActionResult<{ id: string; active: boolean }>> {
  return runAction(async () => {
    const data = announcementToggleSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.setAnnouncementActive(ctx, data.id, data.active);
    refreshWorkspacePages();
    return result;
  });
}
