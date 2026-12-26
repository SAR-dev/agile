"use server";

import { checkRateLimit } from "@/lib/auth/rate-limit";
import { assertCanSetStatus } from "@/lib/feedback/access";
import { cancelPhotoUpload, confirmPhotoUpload, requestPhotoUpload } from "@/lib/feedback/photos";
import { createPost, createReply, deletePost, deleteReply, setStatus, setVote } from "@/lib/feedback/posts";
import {
  createPostSchema,
  createReplySchema,
  photoIdSchema,
  postIdSchema,
  replyIdSchema,
  requestPhotoSchema,
  setStatusSchema,
  voteSchema,
} from "@/lib/feedback/schemas";
import type { Ctx } from "@/lib/permissions/can";
import { defineAction, signedInOnly } from "./_define";

const MINUTE = 60_000;
const limit = (ctx: Ctx, name: string, max: number, windowMs: number) => checkRateLimit(`feedback:${name}:${ctx.userId}`, max, windowMs);

export const createFeedbackPostAction = defineAction({
  name: "feedback.createPost",
  schema: createPostSchema,
  authorize: signedInOnly,
  run: async (ctx, data) => {
    await limit(ctx, "post", 10, 60 * MINUTE);
    return createPost(ctx, data);
  },
});

export const createFeedbackReplyAction = defineAction({
  name: "feedback.createReply",
  schema: createReplySchema,
  authorize: signedInOnly,
  run: async (ctx, data) => {
    await limit(ctx, "reply", 30, 10 * MINUTE);
    return createReply(ctx, data);
  },
});

export const voteFeedbackPostAction = defineAction({
  name: "feedback.vote",
  schema: voteSchema,
  authorize: signedInOnly,
  run: async (ctx, data) => {
    await limit(ctx, "vote", 60, MINUTE);
    return setVote(ctx, data.postId, data.voted);
  },
});

export const setFeedbackStatusAction = defineAction({
  name: "feedback.setStatus",
  schema: setStatusSchema,
  authorize: assertCanSetStatus,
  run: (ctx, data) => setStatus(ctx, data),
});

/** Ownership depends on the stored author, so the service authorizes after loading the row. */
export const deleteFeedbackPostAction = defineAction({
  name: "feedback.deletePost",
  schema: postIdSchema,
  authorize: signedInOnly,
  run: (ctx, data) => deletePost(ctx, data.postId),
});

export const deleteFeedbackReplyAction = defineAction({
  name: "feedback.deleteReply",
  schema: replyIdSchema,
  authorize: signedInOnly,
  run: (ctx, data) => deleteReply(ctx, data.replyId),
});

export const requestFeedbackPhotoAction = defineAction({
  name: "feedback.requestPhoto",
  schema: requestPhotoSchema,
  authorize: signedInOnly,
  run: async (ctx, data) => {
    await limit(ctx, "photo", 40, 10 * MINUTE);
    return requestPhotoUpload(ctx, data);
  },
});

export const confirmFeedbackPhotoAction = defineAction({
  name: "feedback.confirmPhoto",
  schema: photoIdSchema,
  authorize: signedInOnly,
  run: (ctx, data) => confirmPhotoUpload(ctx, data.photoId),
});

export const cancelFeedbackPhotoAction = defineAction({
  name: "feedback.cancelPhoto",
  schema: photoIdSchema,
  authorize: signedInOnly,
  run: (ctx, data) => cancelPhotoUpload(ctx, data.photoId),
});
