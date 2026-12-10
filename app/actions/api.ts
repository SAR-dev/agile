"use server";

import type { ActionResult } from "@/lib/action-result";
import { createTokenActionSchema, tokenTargetActionSchema } from "@/lib/api/schemas";
import { type ApiTokenView, createToken, revokeToken } from "@/lib/api/tokens";
import { getBySlugScoped } from "@/lib/workspaces/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

export type CreatedToken = ApiTokenView & { plainToken: string };

export async function createTokenAction(input: unknown): Promise<ActionResult<CreatedToken>> {
  return runAction(async () => {
    const data = createTokenActionSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const created = await createToken(ctx, workspace.id, data);
    refreshWorkspacePages();
    return { ...created.token, plainToken: created.plainToken };
  });
}

export async function revokeTokenAction(input: unknown): Promise<ActionResult<ApiTokenView>> {
  return runAction(async () => {
    const data = tokenTargetActionSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const revoked = await revokeToken(ctx, workspace.id, data.id);
    refreshWorkspacePages();
    return revoked;
  });
}
