"use server";

import type { ActionResult } from "@/lib/action-result";
import { create, remove, toggleReaction, update } from "@/lib/comments/mutations";
import type { CommentNode } from "@/lib/comments/read-model";
import { createCommentSchema, deleteCommentSchema, reactionSchema, updateCommentSchema } from "@/lib/comments/schemas";
import { assertCan } from "@/lib/permissions/can";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

export async function createCommentAction(input: unknown): Promise<ActionResult<CommentNode>> {
  return runAction(async () => {
    const data = createCommentSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId });
    const created = await create(ctx, data.workspaceId, data.key, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateCommentAction(input: unknown): Promise<ActionResult<CommentNode>> {
  return runAction(async () => {
    const data = updateCommentSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId });
    const updated = await update(ctx, data.workspaceId, data.key, data.commentId, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function deleteCommentAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = deleteCommentSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId });
    const removed = await remove(ctx, data.workspaceId, data.key, data.commentId);
    refreshWorkspacePages();
    return removed;
  });
}

export async function toggleReactionAction(input: unknown): Promise<ActionResult<CommentNode>> {
  return runAction(async () => {
    const data = reactionSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId });
    const updated = await toggleReaction(ctx, data.workspaceId, data.key, data.commentId, data.emoji);
    refreshWorkspacePages();
    return updated;
  });
}
