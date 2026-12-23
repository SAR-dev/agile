import { z } from "zod";
import { imageSettingsWriteSchema } from "@/lib/images/policy";
import { isSingleLine } from "@/lib/single-line";
import { videoSettingsWriteSchema } from "@/lib/videos/policy";

export const targetUserSchema = z.object({
  userId: z.uuid(),
  active: z.boolean().optional(),
});

export const archiveWorkspaceSchema = z.object({
  slug: z.string().min(1).max(80),
  archived: z.boolean(),
});

export const quotaSchema = z.object({
  slug: z.string().min(1).max(80),
  quotaBytes: z
    .number()
    .int()
    .min(0)
    .max(1024 * 1024 * 1024 * 1024)
    .nullable(),
});

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(80),
  ownerEmail: z.email(),
  ownerName: z.string().trim().min(1).max(80),
});

export const announcementSchema = z.object({
  message: z.string().trim().min(1).max(500).refine(isSingleLine, "Must be a single line"),
  kind: z.enum(["info", "warning", "maintenance"]),
  endsAt: z.iso
    .datetime()
    .refine((value) => Date.parse(value) > Date.now(), "Must be in the future")
    .nullable()
    .optional(),
});

/** Instance image-processing policies (per upload context); shape lives in lib/images/policy. */
export const imageSettingsSchema = imageSettingsWriteSchema;

/** Instance video-processing policies (per upload context); shape lives in lib/videos/policy. */
export const videoSettingsSchema = videoSettingsWriteSchema;

export const announcementToggleSchema = z.object({
  id: z.uuid(),
  active: z.boolean(),
});

/** A user's title, set instance-wide by a system admin; null clears it. */
export const userTitleSchema = z.object({
  userId: z.uuid(),
  title: z.string().trim().max(80).refine(isSingleLine, "Must be a single line").nullable(),
});
