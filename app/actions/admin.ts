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
  reactionEmojisSchema,
  resendSetupSchema,
  setOwnerSchema,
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

/**
 * The setup link travels by email only. Returning it to the browser would let
 * any system admin open it in a private window and claim the owner account —
 * accepting needs no proof of owning the address. On delivery failure the
 * dialog offers `adminResendSetupEmailAction`, which rotates the token and
 * emails a fresh link.
 */
export async function adminCreateWorkspaceAction(
  input: unknown,
): Promise<ActionResult<{ id: string; slug: string; name: string; emailed: boolean }>> {
  return runAction(async () => {
    const data = createWorkspaceSchema.parse(input);
    const ctx = await requireCtx();
    const created = await service.createWorkspace(ctx, data);
    const emailed = await emailSetupLink(ctx.userId, created.ownerEmail, {
      workspaceName: created.name,
      setupToken: created.setupToken,
      locale: created.locale,
    });
    refreshWorkspacePages();
    return { id: created.id, slug: created.slug, name: created.name, emailed };
  });
}

export async function adminResendSetupEmailAction(input: unknown): Promise<ActionResult<{ emailed: boolean }>> {
  return runAction(async () => {
    const data = resendSetupSchema.parse(input);
    const ctx = await requireCtx();
    const resent = await service.resendWorkspaceSetup(ctx, data.slug);
    const emailed = await emailSetupLink(ctx.userId, resent.ownerEmail, {
      workspaceName: resent.name,
      setupToken: resent.setupToken,
      locale: resent.locale,
    });
    return { emailed };
  });
}

export async function adminSetWorkspaceOwnerAction(
  input: unknown,
): Promise<ActionResult<{ email: string; slug: string; created: boolean }>> {
  return runAction(async () => {
    const data = setOwnerSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.setWorkspaceOwner(ctx, data);
    refreshWorkspacePages();
    return result;
  });
}

/** Emails the one-time setup link; `false` means delivery failed (the caller offers a resend). */
async function emailSetupLink(
  actorId: string,
  ownerEmail: string,
  input: { workspaceName: string; setupToken: string; locale: string | null },
): Promise<boolean> {
  const actor = await findUserById(actorId);
  return sendInviteEmail(ownerEmail, {
    workspaceName: input.workspaceName,
    inviterName: actor?.name ?? "A teammate",
    inviteUrl: `${env.APP_URL}/invite/${input.setupToken}`,
    expiresInDays: 7,
    locale: resolveLocale({ userLocale: input.locale }),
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

export async function adminSetReactionEmojisAction(input: unknown): Promise<ActionResult<string[]>> {
  return runAction(async () => {
    const data = reactionEmojisSchema.parse(input);
    const ctx = await requireCtx();
    const emojis = await service.setReactionEmojis(ctx, data.workspaceId, data.key, data.emojis);
    refreshWorkspacePages();
    return emojis;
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
