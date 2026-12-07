import { z } from "zod";
import { MAX_ATTACHMENT_BYTES } from "./limits";

export const requestUploadSchema = z.object({
  issueId: z.string().uuid(),
  filename: z
    .string()
    .min(1)
    .max(255)
    .refine((name) => !name.includes("/") && !name.includes("\\") && name !== "..", "Invalid file name"),
  sizeBytes: z.number().int().positive().max(MAX_ATTACHMENT_BYTES),
  mimeType: z.string().min(3).max(127),
});

export const attachmentIdSchema = z.object({
  attachmentId: z.string().uuid(),
});

export const linkToCommentSchema = z.object({
  commentId: z.string().uuid(),
  attachmentIds: z.array(z.string().uuid()).min(1).max(10),
});
