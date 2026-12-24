import { z } from "zod";

const scope = z.object({ workspaceId: z.uuid() });
const key = z.string().regex(/^[A-Z][A-Z0-9]*-\d+$/);
const bodyFields = {
  // May be empty for an image-only comment; see `hasBody`.
  body: z.string().max(10000),
  bodyJson: z.record(z.string(), z.unknown()).optional(),
};

/** Plain text, or a rich document whose content the mutation then validates. */
const hasBody = (data: { body: string; bodyJson?: Record<string, unknown> }) =>
  data.body.length > 0 || Object.keys(data.bodyJson ?? {}).length > 0;
const bodyRequired = { path: ["body"], message: "Comment is empty" };
const commentId = z.uuid();

export const createCommentSchema = scope
  .extend({
    key,
    ...bodyFields,
    parentId: commentId.optional(),
  })
  .refine(hasBody, bodyRequired);

export const updateCommentSchema = scope
  .extend({
    key,
    commentId,
    ...bodyFields,
  })
  .refine(hasBody, bodyRequired);

export const deleteCommentSchema = scope.extend({ key, commentId });

export const reactionSchema = scope.extend({ key, commentId, emoji: z.string().min(1).max(64) });

export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;

export const listCommentsPageSchema = scope.extend({ key, cursor: z.string().min(1).max(512).optional() });

export const resolveCommentSchema = scope.extend({ key, commentId, resolved: z.boolean() });

export const pinCommentSchema = scope.extend({ key, commentId, pinned: z.boolean() });

export const listClosedCommentsPageSchema = listCommentsPageSchema.extend({ commentId: commentId.optional() });

export const listRepliesPageSchema = scope.extend({
  key,
  rootId: commentId,
  cursor: z.string().min(1).max(512).optional(),
});
