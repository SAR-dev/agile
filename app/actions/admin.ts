"use server";

import { resolveLocale } from "@/i18n/resolve";
import type { ActionResult } from "@/lib/action-result";
import {
  announcementSchema,
  announcementToggleSchema,
  archiveWorkspaceSchema,
  createWorkspaceSchema,
  imageSettingsSchema,
  quotaSchema,
  targetUserSchema,
  userTitleSchema,
  videoSettingsSchema,
} from "@/lib/admin/schemas";
import * as service from "@/lib/admin/service";
import { virusScanSettingsSchema } from "@/lib/attachments/virus-scan";
import { findUserById } from "@/lib/auth/user";
import { sendInviteEmail } from "@/lib/email";
import { env } from "@/lib/env";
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

export async function adminSetUserTitleAction(input: unknown): Promise<ActionResult<{ userId: string; jobTitle: string | null }>> {
  return runAction(async () => {
    const data = userTitleSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.setUserTitle(ctx, data.userId, data.title);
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

export async function adminCreateWorkspaceAction(
  input: unknown,
): Promise<ActionResult<{ id: string; slug: string; name: string; setupUrl: string }>> {
  return runAction(async () => {
    const data = createWorkspaceSchema.parse(input);
    const ctx = await requireCtx();
    const created = await service.createWorkspace(ctx, data);
    const setupUrl = `${env.APP_URL}/invite/${created.setupToken}`;
    const admin = await findUserById(ctx.userId);
    await sendInviteEmail(created.ownerEmail, {
      workspaceName: created.name,
      inviterName: admin?.name ?? "A teammate",
      inviteUrl: setupUrl,
      expiresInDays: 7,
      locale: resolveLocale({ userLocale: created.locale }),
    });
    refreshWorkspacePages();
    return { id: created.id, slug: created.slug, name: created.name, setupUrl };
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

export async function adminSetImageSettingsAction(input: unknown) {
  return runAction(async () => {
    const data = imageSettingsSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.setImageSettings(ctx, data);
    refreshWorkspacePages();
    return result;
  });
}

export async function adminSetVideoSettingsAction(input: unknown) {
  return runAction(async () => {
    const data = videoSettingsSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.setVideoSettings(ctx, data);
    refreshWorkspacePages();
    return result;
  });
}

export async function adminSetVirusScanSettingsAction(input: unknown) {
  return runAction(async () => {
    const data = virusScanSettingsSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.setVirusScanSettings(ctx, data);
    refreshWorkspacePages();
    return result;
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
