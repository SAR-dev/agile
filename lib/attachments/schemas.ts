import { z } from "zod";
import { uploadContextSchema } from "@/lib/images/context";
import { MAX_ATTACHMENT_BYTES } from "./limits";

const fileFields = z.object({
  filename: z
    .string()
    .min(1)
    .max(255)
    .refine((name) => !name.includes("/") && !name.includes("\\") && name !== "..", "Invalid file name"),
  sizeBytes: z.number().int().positive().max(MAX_ATTACHMENT_BYTES),
  mimeType: z.string().min(3).max(127),
});

/** The upload's parent is an issue or a wiki page — exactly one. `context` selects the image policy and must fit the parent (checked server-side). */
export const requestUploadSchema = fileFields
  .extend({
    issueId: z.string().uuid().optional(),
    pageId: z.string().uuid().optional(),
    context: uploadContextSchema.optional(),
  })
  .refine((data) => Boolean(data.issueId) !== Boolean(data.pageId), {
    message: "Provide exactly one of issueId or pageId",
    path: ["issueId"],
  });

export const attachmentIdSchema = z.object({
  attachmentId: z.string().uuid(),
});

export const pageIdSchema = z.object({
  pageId: z.string().uuid(),
});

export const linkToCommentSchema = z.object({
  commentId: z.string().uuid(),
  attachmentIds: z.array(z.string().uuid()).min(1).max(10),
});
