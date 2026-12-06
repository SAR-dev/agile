"use server";

import type { ActionResult } from "@/lib/action-result";
import { createCommentSchema, deleteCommentSchema, reactionSchema, updateCommentSchema } from "@/lib/comments/schemas";
import * as service from "@/lib/comments/service";
import { assertCan } from "@/lib/permissions/can";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

export async function createCommentAction(input: unknown): Promise<ActionResult<service.CommentNode>> {
  return runAction(async () => {
    const data = createCommentSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId });
    const created = await service.create(ctx, data.workspaceId, data.key, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateCommentAction(input: unknown): Promise<ActionResult<service.CommentNode>> {
  return runAction(async () => {
    const data = updateCommentSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId });
    const updated = await service.update(ctx, data.workspaceId, data.key, data.commentId, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function deleteCommentAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = deleteCommentSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId });
    const removed = await service.remove(ctx, data.workspaceId, data.key, data.commentId);
    refreshWorkspacePages();
    return removed;
  });
}

export async function toggleReactionAction(input: unknown): Promise<ActionResult<service.CommentNode>> {
  return runAction(async () => {
    const data = reactionSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId });
    const updated = await service.toggleReaction(ctx, data.workspaceId, data.key, data.commentId, data.emoji);
    refreshWorkspacePages();
    return updated;
  });
}
