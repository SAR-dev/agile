import { z } from "zod";
import { imageProcessingSettingsSchema } from "@/lib/images/policy";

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
  message: z.string().trim().min(1).max(500),
  kind: z.enum(["info", "warning", "maintenance"]),
  endsAt: z.iso.datetime().nullable().optional(),
});

/** Instance image-processing policies (per upload context); shape lives in lib/images/policy. */
export const imageSettingsSchema = imageProcessingSettingsSchema;

export const announcementToggleSchema = z.object({
  id: z.uuid(),
  active: z.boolean(),
});
