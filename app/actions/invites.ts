"use server";

import type { ActionResult } from "@/lib/action-result";
import { assertCan } from "@/lib/permissions/can";
import { inviteIdSchema, inviteMembersSchema } from "@/lib/workspaces/schemas";
import * as service from "@/lib/workspaces/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

export async function inviteMembersAction(input: unknown): Promise<ActionResult<service.SentInvite[]>> {
  return runAction(async () => {
    const data = inviteMembersSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await service.getBySlugScoped(ctx, data.slug);
    assertCan(ctx, "member:invite", { workspaceId: workspace.id });
    const invites = await service.invite(ctx, data.slug, data.emails, data.role);
    refreshWorkspacePages();
    return invites;
  });
}

export async function resendInviteAction(input: unknown): Promise<ActionResult<service.SentInvite>> {
  return runAction(async () => {
    const data = inviteIdSchema.parse(input);
    const ctx = await requireCtx();
    const invite = await service.getInviteScoped(ctx, data.id);
    assertCan(ctx, "member:invite", { workspaceId: invite.workspaceId });
    const resent = await service.resendInvite(ctx, data.id);
    refreshWorkspacePages();
    return resent;
  });
}

export async function revokeInviteAction(input: unknown): Promise<ActionResult<{ id: string; revokedAt: Date }>> {
  return runAction(async () => {
    const data = inviteIdSchema.parse(input);
    const ctx = await requireCtx();
    const invite = await service.getInviteScoped(ctx, data.id);
    assertCan(ctx, "member:invite", { workspaceId: invite.workspaceId });
    const revoked = await service.revokeInvite(ctx, data.id);
    refreshWorkspacePages();
    return revoked;
  });
}
