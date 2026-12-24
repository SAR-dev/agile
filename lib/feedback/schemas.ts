import { z } from "zod";
import { ABSOLUTE_MAX_FILE_SIZE_BYTES } from "@/lib/images/context";

export const FEEDBACK_KINDS = ["bug", "feature"] as const;
export const FEEDBACK_STATUSES = ["open", "planned", "done", "declined"] as const;
export const FEEDBACK_PHOTO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const FEEDBACK_TITLE_MAX = 200;
export const FEEDBACK_BODY_MAX = 10_000;
export const FEEDBACK_PAGE_SIZE = 30;

const kind = z.enum(FEEDBACK_KINDS);
const status = z.enum(FEEDBACK_STATUSES);
/** Upper bound of the input only; the admin's per-post limit is enforced by the service. */
const photoIds = z
  .array(z.uuid())
  .max(999)
  .refine((ids) => new Set(ids).size === ids.length, "Duplicate photo")
  .default([]);
const body = z.string().trim().min(1).max(FEEDBACK_BODY_MAX);

export const createPostSchema = z.object({
  kind,
  title: z.string().trim().min(1).max(FEEDBACK_TITLE_MAX),
  body,
  photoIds,
});
export const createReplySchema = z.object({ postId: z.uuid(), body, photoIds });
export const postIdSchema = z.object({ postId: z.uuid() });
export const replyIdSchema = z.object({ replyId: z.uuid() });
export const voteSchema = z.object({ postId: z.uuid(), voted: z.boolean() });
export const setStatusSchema = z.object({ postId: z.uuid(), status });
export const listPostsSchema = z.object({
  kind: kind.optional(),
  status: status.optional(),
  sort: z.enum(["votes", "newest"]).default("votes"),
  page: z.number().int().min(1).max(10_000).default(1),
});
export const requestPhotoSchema = z.object({
  filename: z
    .string()
    .min(1)
    .max(255)
    .refine((name) => !name.includes("/") && !name.includes("\\") && name !== "..", "Invalid file name"),
  sizeBytes: z.number().int().positive().max(ABSOLUTE_MAX_FILE_SIZE_BYTES),
  mimeType: z.enum(FEEDBACK_PHOTO_MIME_TYPES),
});
export const photoIdSchema = z.object({ photoId: z.uuid() });
