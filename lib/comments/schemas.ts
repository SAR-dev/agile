import { z } from "zod";

const scope = z.object({ workspaceId: z.uuid() });
const key = z.string().regex(/^[A-Z][A-Z0-9]*-\d+$/);
const bodyFields = {
  body: z.string().min(1).max(10000),
  bodyJson: z.record(z.string(), z.unknown()).optional(),
};
const commentId = z.uuid();

export const createCommentSchema = scope.extend({
  key,
  ...bodyFields,
  parentId: commentId.optional(),
});

export const updateCommentSchema = scope.extend({
  key,
  commentId,
  ...bodyFields,
});

export const deleteCommentSchema = scope.extend({ key, commentId });

export const reactionSchema = scope.extend({ key, commentId, emoji: z.string().min(1).max(64) });

export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;

export const listCommentsPageSchema = scope.extend({ key, cursor: z.string().min(1).max(512).optional() });

export const listRepliesPageSchema = scope.extend({
  key,
  rootId: commentId,
  cursor: z.string().min(1).max(512).optional(),
});
