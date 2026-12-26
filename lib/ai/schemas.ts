import { z } from "zod";

const slug = z.string().min(1).max(80);

export const aiSettingsSlugSchema = z.object({ slug });

export const aiSettingsSaveSchema = z.object({
  slug,
  baseUrl: z.string().trim().min(1).max(2048),
  model: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/^[^\p{Cc}]+$/u, "The model name contains invalid characters"),
  /** Absent keeps the stored key; `clearApiKey` removes it; a string replaces it. */
  apiKey: z.string().trim().min(1).max(4096).optional(),
  clearApiKey: z.boolean().optional(),
  /** Optimistic concurrency: the `updatedAt` the form was rendered with. */
  expectedUpdatedAt: z.string().optional(),
});

export const aiEnabledSchema = z.object({ slug, enabled: z.boolean() });
export const aiUploadsSchema = z.object({ slug, supportsImages: z.boolean().optional(), allowPdfUploads: z.boolean().optional() });

export type AiSettingsSaveInput = z.infer<typeof aiSettingsSaveSchema>;
