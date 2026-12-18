"use server";

import { create, remove, toggleReaction, update } from "@/lib/comments/mutations";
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
import { defineAction } from "./_define";

/**
 * Comment writes return the touched node and never revalidate workspace pages:
 * the thread patches its local state (created/edited/deleted/reaction), so a
 * whole `getIssueViewData` reload per comment would be wasted work.
 */
export const createCommentAction = defineAction({
  name: "comments.create",
  schema: createCommentSchema,
  workspaceId: (data) => data.workspaceId,
  authorize: (ctx, data) => assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId }),
  run: (ctx, data) => create(ctx, data.workspaceId, data.key, data),
});

export const updateCommentAction = defineAction({
  name: "comments.update",
  schema: updateCommentSchema,
  workspaceId: (data) => data.workspaceId,
  authorize: (ctx, data) => assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId }),
  run: (ctx, data) => update(ctx, data.workspaceId, data.key, data.commentId, data),
});

export const deleteCommentAction = defineAction({
  name: "comments.delete",
  schema: deleteCommentSchema,
  workspaceId: (data) => data.workspaceId,
  authorize: (ctx, data) => assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId }),
  run: (ctx, data) => remove(ctx, data.workspaceId, data.key, data.commentId),
});

export const toggleReactionAction = defineAction({
  name: "comments.reaction",
  schema: reactionSchema,
  workspaceId: (data) => data.workspaceId,
  authorize: (ctx, data) => assertCan(ctx, "issue:comment", { workspaceId: data.workspaceId }),
  run: (ctx, data) => toggleReaction(ctx, data.workspaceId, data.key, data.commentId, data.emoji),
});

export const listCommentsPageAction = defineAction({
  name: "comments.list",
  schema: listCommentsPageSchema,
  workspaceId: (data) => data.workspaceId,
  authorize: (ctx, data) => assertCan(ctx, "issue:view", { workspaceId: data.workspaceId }),
  run: async (ctx, data) => {
    const page = await listForIssuePage(ctx, data.workspaceId, data.key, { cursor: data.cursor });
    return {
      roots: page.roots.map((node) => commentDataFrom(node, ctx.userId)),
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
      focus: page.focus,
    };
  },
});

export const listRepliesPageAction = defineAction({
  name: "comments.listReplies",
  schema: listRepliesPageSchema,
  workspaceId: (data) => data.workspaceId,
  authorize: (ctx, data) => assertCan(ctx, "issue:view", { workspaceId: data.workspaceId }),
  run: async (ctx, data) => {
    const page = await listRepliesPage(ctx, data.workspaceId, data.key, data.rootId, { cursor: data.cursor });
    return {
      replies: page.replies.map((node) => commentDataFrom(node, ctx.userId)),
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
    };
  },
});
