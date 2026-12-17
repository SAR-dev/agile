import { z } from "zod";
import { MAX_AVATAR_BYTES } from "./avatar";

export const requestAvatarUploadSchema = z.object({
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
  sizeBytes: z.number().int().positive().max(MAX_AVATAR_BYTES),
});

export const confirmAvatarUploadSchema = z.object({ storageKey: z.string().min(1).max(200) });
