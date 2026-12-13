"use server";

import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { workspaces } from "@/db/schema/workspaces";
import { resolveLocale } from "@/i18n/resolve";
import type { ActionResult } from "@/lib/action-result";
import { sendInviteEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { assertCan } from "@/lib/permissions/can";
import { getInviteScoped, invite, resendInvite, revokeInvite } from "@/lib/workspaces/invites";
import { inviteIdSchema, inviteMembersSchema } from "@/lib/workspaces/schemas";
import { getBySlugScoped } from "@/lib/workspaces/service";
import type { SentInvite } from "@/lib/workspaces/types";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

async function inviterName(userId: string): Promise<string> {
  const [row] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.name ?? "A teammate";
}

async function sendInvite(to: string, token: string, workspaceName: string, inviter: string, locale: string | null): Promise<void> {
  // Best-effort like other invite mail: failures are logged in lib/email.ts
  // and the invite itself is already persisted.
  await sendInviteEmail(to, {
    workspaceName,
    inviterName: inviter,
    inviteUrl: `${env.APP_URL}/invite/${token}`,
    expiresInDays: 7,
    locale: resolveLocale({ userLocale: locale }),
  });
}

export async function inviteMembersAction(input: unknown): Promise<ActionResult<SentInvite[]>> {
  return runAction(async () => {
    const data = inviteMembersSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    assertCan(ctx, "member:invite", { workspaceId: workspace.id });
    const invites = await invite(ctx, data.slug, data.emails, data.role);
    const inviter = await inviterName(ctx.userId);
    // The raw token exists only here; the database stores its hash.
    for (const invite of invites) await sendInvite(invite.email, invite.token, workspace.name, inviter, invite.locale);
    refreshWorkspacePages();
    return invites;
  });
}

export async function resendInviteAction(input: unknown): Promise<ActionResult<SentInvite>> {
  return runAction(async () => {
    const data = inviteIdSchema.parse(input);
    const ctx = await requireCtx();
    const invite = await getInviteScoped(ctx, data.id);
    assertCan(ctx, "member:invite", { workspaceId: invite.workspaceId });
    const resent = await resendInvite(ctx, data.id);
    const [workspace] = await db.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, invite.workspaceId)).limit(1);
    const inviter = await inviterName(ctx.userId);
    await sendInvite(resent.email, resent.token, workspace?.name ?? "your workspace", inviter, resent.locale);
    refreshWorkspacePages();
    return resent;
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
