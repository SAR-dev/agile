"use server";

import type { ActionResult } from "@/lib/action-result";
import { create, remove, toggleReaction, update } from "@/lib/comments/mutations";
import type { CommentNode } from "@/lib/comments/read-model";
import { listForIssuePage, listRepliesPage } from "@/lib/comments/read-model";
import {
  createCommentSchema,
  deleteCommentSchema,
  listCommentsPageSchema,
  listRepliesPageSchema,
  reactionSchema,
  updateCommentSchema,
} from "@/lib/comments/schemas";
import { commentDataFrom } from "@/lib/comments/to-data";
import { assertCan } from "@/lib/permissions/can";
import { requireCtx, runAction } from "./_result";

/**
 * Comment writes return the touched node and never revalidate workspace pages:
 * the thread patches its local state (created/edited/deleted/reaction), so a
 * whole `getIssueViewData` reload per comment would be wasted work.
 */
export async function createCommentAction(input: unknown): Promise<ActionResult<CommentNode>> {
  return runAction(async () => {
    const data = createCommentSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId });
    const created = await create(ctx, data.workspaceId, data.key, data);
    return created;
  });
}

export async function updateCommentAction(input: unknown): Promise<ActionResult<CommentNode>> {
  return runAction(async () => {
    const data = updateCommentSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId });
    const updated = await update(ctx, data.workspaceId, data.key, data.commentId, data);
    return updated;
  });
}

export async function deleteCommentAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = deleteCommentSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId });
    const removed = await remove(ctx, data.workspaceId, data.key, data.commentId);
    return removed;
  });
}

export async function toggleReactionAction(input: unknown): Promise<ActionResult<CommentNode>> {
  return runAction(async () => {
    const data = reactionSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId });
    const updated = await toggleReaction(ctx, data.workspaceId, data.key, data.commentId, data.emoji);
    return updated;
  });
}

export async function listCommentsPageAction(input: unknown) {
  return runAction(async () => {
    const data = listCommentsPageSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const page = await listForIssuePage(ctx, data.workspaceId, data.key, { cursor: data.cursor });
    return {
      roots: page.roots.map((node) => commentDataFrom(node, ctx.userId)),
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
      focus: page.focus,
    };
  });
}

export async function listRepliesPageAction(input: unknown) {
  return runAction(async () => {
    const data = listRepliesPageSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const page = await listRepliesPage(ctx, data.workspaceId, data.key, data.rootId, { cursor: data.cursor });
    return {
      replies: page.replies.map((node) => commentDataFrom(node, ctx.userId)),
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
    };
  });
}
