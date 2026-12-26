"use server";

import { resolveLocale } from "@/i18n/resolve";
import type { ActionResult } from "@/lib/action-result";
import { findUserById } from "@/lib/auth/user";
import { sendInviteEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { assertCan } from "@/lib/permissions/can";
import { getInviteScoped, invite, resendInvite, revokeInvite } from "@/lib/workspaces/invites";
import { inviteIdSchema, inviteMembersSchema } from "@/lib/workspaces/schemas";
import { getByIdScoped, getBySlugScoped } from "@/lib/workspaces/service";
import type { InviteResult, SentInvite } from "@/lib/workspaces/types";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

async function inviterName(userId: string): Promise<string> {
  const user = await findUserById(userId);
  return user?.name ?? "A teammate";
}

/** Emails the link (its only way out of the server) and returns the token-free result. */
async function sendInvite(sent: SentInvite, workspaceName: string, inviter: string): Promise<InviteResult> {
  // Failures are logged in lib/email.ts and reported as `emailed: false`; the
  // invite is persisted, so the owner can resend it.
  const emailed = await sendInviteEmail(sent.email, {
    workspaceName,
    inviterName: inviter,
    inviteUrl: `${env.APP_URL}/invite/${sent.token}`,
    expiresInDays: 7,
    locale: resolveLocale({ userLocale: sent.locale }),
  });
  return { id: sent.id, email: sent.email, role: sent.role, expiresAt: sent.expiresAt, emailed };
}

export async function inviteMembersAction(input: unknown): Promise<ActionResult<InviteResult[]>> {
  return runAction(async () => {
    const data = inviteMembersSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    assertCan(ctx, "member:invite", { workspaceId: workspace.id });
    const invites = await invite(ctx, data.slug, data.emails, data.role);
    const inviter = await inviterName(ctx.userId);
    const results: InviteResult[] = [];
    for (const sent of invites) results.push(await sendInvite(sent, workspace.name, inviter));
    refreshWorkspacePages();
    return results;
  });
}

export async function resendInviteAction(input: unknown): Promise<ActionResult<InviteResult>> {
  return runAction(async () => {
    const data = inviteIdSchema.parse(input);
    const ctx = await requireCtx();
    const invite = await getInviteScoped(ctx, data.id);
    assertCan(ctx, "member:invite", { workspaceId: invite.workspaceId });
    const resent = await resendInvite(ctx, data.id);
    const workspace = await getByIdScoped(ctx, invite.workspaceId).catch(() => null);
    const inviter = await inviterName(ctx.userId);
    const result = await sendInvite(resent, workspace?.name ?? "your workspace", inviter);
    refreshWorkspacePages();
    return result;
  });
}

export async function revokeInviteAction(input: unknown): Promise<ActionResult<{ id: string; revokedAt: Date }>> {
  return runAction(async () => {
    const data = inviteIdSchema.parse(input);
    const ctx = await requireCtx();
    const invite = await getInviteScoped(ctx, data.id);
    assertCan(ctx, "member:invite", { workspaceId: invite.workspaceId });
    const revoked = await revokeInvite(ctx, data.id);
    refreshWorkspacePages();
    return revoked;
  });
}
