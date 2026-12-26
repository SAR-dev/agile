import { z } from "zod";
import { ABSOLUTE_MAX_FILE_SIZE_BYTES, uploadContextSchema } from "@/lib/images/context";

const fileFields = z.object({
  filename: z
    .string()
    .min(1)
    .max(255)
    .refine((name) => !name.includes("/") && !name.includes("\\") && name !== "..", "Invalid file name"),
  // Absolute sanity ceiling only; the per-context limit is enforced in requestUpload.
  sizeBytes: z.number().int().positive().max(ABSOLUTE_MAX_FILE_SIZE_BYTES),
  mimeType: z.string().min(3).max(127),
});

/** The upload's parent is an ticket, a wiki page or a meeting — exactly one. `context` selects the image policy and must fit the parent (checked server-side). */
export const requestUploadSchema = fileFields
  .extend({
    ticketId: z.string().uuid().optional(),
    pageId: z.string().uuid().optional(),
    meetingId: z.string().uuid().optional(),
    context: uploadContextSchema.optional(),
  })
  .refine((data) => [data.ticketId, data.pageId, data.meetingId].filter(Boolean).length === 1, {
    message: "Provide exactly one of ticketId, pageId or meetingId",
    path: ["ticketId"],
  });

export const attachmentIdSchema = z.object({
  attachmentId: z.string().uuid(),
});

export const pageIdSchema = z.object({
  pageId: z.string().uuid(),
});

export const linkToCommentSchema = z.object({
  commentId: z.string().uuid(),
  attachmentIds: z.array(z.string().uuid()).min(1).max(999),
});
