import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/index";
import { instanceSettings } from "@/db/schema/settings";
import { logger } from "@/lib/logger";

/**
 * Per-context image processing policies, stored instance-wide as the
 * `image_processing` settings row and edited by system admins. Every
 * context defaults to `off` with today's thumbnail settings, so behaviour
 * is unchanged until an admin opts a context in. See the image
 * processing entry in docs/decisions.md.
 */
export const IMAGE_PROCESSING_KEY = "image_processing";

export { resolveUploadLimits, UPLOAD_CONTEXTS, type UploadContext, type UploadLimits, uploadContextSchema } from "./context";

import { MAX_PROJECT_ICON_UPLOAD_BYTES } from "@/lib/projects/icons";
import { resolveUploadLimits, type UploadContext, type UploadLimits } from "./context";

export const imageRunAtSchema = z.enum(["off", "browser", "server", "background"]);
export const imagePresetSchema = z.enum(["off", "light", "balanced", "aggressive", "custom"]);
export const imageFormatSchema = z.enum(["keep", "webp", "avif", "jpeg"]);
export const imagePngModeSchema = z.enum(["preserve", "convert"]);

const uploadBytesSchema = z
  .number()
  .int()
  .min(1024)
  .max(1024 * 1024 * 1024);

export const contextImagePolicySchema = z.object({
  /** Where processing runs. Phase 1 implements `server` (at confirm time); `browser`/`background` are recognised but act as off. */
  runAt: imageRunAtSchema.default("off"),
  preset: imagePresetSchema.default("off"),
  format: imageFormatSchema.default("keep"),
  quality: z.number().int().min(1).max(100).default(80),
  /** Long-edge cap in pixels; null (or 0 in stored JSON) means no resize. */
  maxLongEdge: z.number().int().min(0).max(20_000).nullable().default(null),
  stripMetadata: z.boolean().default(false),
  /** Skip files smaller than this many bytes. */
  minSizeBytes: z
    .number()
    .int()
    .min(0)
    .max(25 * 1024 * 1024)
    .default(0),
  keepIfSmaller: z.boolean().default(true),
  /** `preserve`: PNG screenshots are never converted to a lossy format. `convert`: the chosen format applies to PNGs too. */
  pngMode: imagePngModeSchema.default("preserve"),
  /** Replace the stored original in place; when false the processed bytes are stored under a new key and the original object is kept. */
  replaceOriginal: z.boolean().default(true),
  /** Thumbnail width in pixels; 0 disables thumbnail generation. */
  thumbnailWidth: z.number().int().min(0).max(4096).default(640),
  thumbnailQuality: z.number().int().min(1).max(100).default(75),
  /** Per-context upload limit for files without a kind limit (documents, archives, text): largest accepted file in bytes; absent = context default. */
  maxFileSizeBytes: uploadBytesSchema.optional(),
  /** Per-context limits for images, video and audio; absent = the general limit above. */
  maxImageBytes: uploadBytesSchema.optional(),
  maxVideoBytes: uploadBytesSchema.optional(),
  maxAudioBytes: uploadBytesSchema.optional(),
  /** Per-context upload limit: max files per target (ticket/comment/page); 0 = unlimited; absent = context default. */
  maxFiles: z.number().int().min(0).max(999).optional(),
});
export type ContextImagePolicy = z.infer<typeof contextImagePolicySchema>;

export const DEFAULT_FEEDBACK_USER_STORAGE_BYTES = 100 * 1024 * 1024;

/**
 * The feedback board's policy. It differs from the other contexts in being on by
 * default (WebP 80, 1920 px, metadata stripped) and in having a per-user storage cap,
 * because feedback photos belong to no workspace quota.
 */
export const feedbackImagePolicySchema = contextImagePolicySchema.extend({
  runAt: imageRunAtSchema.default("server"),
  preset: imagePresetSchema.default("custom"),
  format: imageFormatSchema.default("webp"),
  maxLongEdge: z.number().int().min(0).max(20_000).nullable().default(1920),
  stripMetadata: z.boolean().default(true),
  maxUserStorageBytes: z
    .number()
    .int()
    .min(1024 * 1024)
    .max(100 * 1024 * 1024 * 1024)
    .default(DEFAULT_FEEDBACK_USER_STORAGE_BYTES),
});
export type FeedbackImagePolicy = z.infer<typeof feedbackImagePolicySchema>;

const contextsSchema = z.object({
  // prefault (not default): the {} fallback is parsed through the policy
  // schema so every missing context gets the full default policy.
  ticket: contextImagePolicySchema.prefault({}),
  comment: contextImagePolicySchema.prefault({}),
  wiki: contextImagePolicySchema.prefault({}),
  project_icon: contextImagePolicySchema.prefault({}),
  feedback: feedbackImagePolicySchema.prefault({}),
});

export const imageProcessingSettingsSchema = z.object({
  contexts: contextsSchema.prefault({}),
});
export type ImageProcessingSettings = z.infer<typeof imageProcessingSettingsSchema>;

/**
 * Admin write schema. Stricter than the read schema on purpose: a stored value
 * that fails the read schema resets every image setting to defaults, so
 * ceilings are rejected here, at save time, with a field error instead.
 */
export const imageSettingsWriteSchema = imageProcessingSettingsSchema.superRefine((settings, ctx) => {
  const iconLimit = settings.contexts.project_icon.maxFileSizeBytes;
  if (iconLimit !== undefined && iconLimit > MAX_PROJECT_ICON_UPLOAD_BYTES) {
    ctx.addIssue({
      code: "custom",
      path: ["contexts", "project_icon", "maxFileSizeBytes"],
      message: "Project icons cannot exceed 5 MB",
    });
  }
});

export const DEFAULT_IMAGE_POLICY: ContextImagePolicy = contextImagePolicySchema.parse({});

export const DEFAULT_IMAGE_SETTINGS: ImageProcessingSettings = imageProcessingSettingsSchema.parse({});

type ProcessingFields = Pick<
  ContextImagePolicy,
  "format" | "quality" | "maxLongEdge" | "stripMetadata" | "minSizeBytes" | "keepIfSmaller" | "pngMode" | "replaceOriginal"
>;

const PRESETS: Record<"light" | "balanced" | "aggressive", ProcessingFields> = {
  light: {
    format: "webp",
    quality: 82,
    maxLongEdge: 2560,
    stripMetadata: true,
    minSizeBytes: 102_400,
    keepIfSmaller: true,
    pngMode: "preserve",
    replaceOriginal: true,
  },
  balanced: {
    format: "webp",
    quality: 75,
    maxLongEdge: 1920,
    stripMetadata: true,
    minSizeBytes: 51_200,
    keepIfSmaller: true,
    pngMode: "preserve",
    replaceOriginal: true,
  },
  aggressive: {
    format: "webp",
    quality: 65,
    maxLongEdge: 1280,
    stripMetadata: true,
    minSizeBytes: 20_480,
    keepIfSmaller: true,
    pngMode: "convert",
    replaceOriginal: true,
  },
};

/**
 * The concrete policy a context runs with: named presets contribute their
 * processing fields, `custom` uses the stored fields as-is, and thumbnail
 * settings always come from the stored policy.
 */
export function resolveContextPolicy(raw: ContextImagePolicy): ContextImagePolicy {
  const preset = raw.preset === "light" || raw.preset === "balanced" || raw.preset === "aggressive" ? PRESETS[raw.preset] : null;
  return { ...raw, ...(preset ?? {}), maxLongEdge: (preset ?? raw).maxLongEdge || null };
}

const CACHE_TTL_MS = 30_000;
let cache: { settings: ImageProcessingSettings; expiresAt: number } | null = null;

/** Drop the in-process cache (called after an admin saves new settings). */
export function invalidateImagePolicyCache(): void {
  cache = null;
}

/** The stored settings, validated; defaults when the row is absent or invalid. */
export async function getImageSettings(): Promise<ImageProcessingSettings> {
  if (cache && cache.expiresAt > Date.now()) return cache.settings;
  const [row] = await db
    .select({ value: instanceSettings.value })
    .from(instanceSettings)
    .where(eq(instanceSettings.key, IMAGE_PROCESSING_KEY))
    .limit(1);
  let settings = DEFAULT_IMAGE_SETTINGS;
  if (row) {
    const parsed = imageProcessingSettingsSchema.safeParse(row.value);
    if (parsed.success) {
      settings = parsed.data;
    } else {
      logger.warn({ err: parsed.error }, "stored image processing settings are invalid; using defaults");
    }
  }
  cache = { settings, expiresAt: Date.now() + CACHE_TTL_MS };
  return settings;
}

/** The effective processing policy for one upload context. */
export async function getImagePolicy(context: UploadContext): Promise<ContextImagePolicy> {
  const settings = await getImageSettings();
  return resolveContextPolicy(settings.contexts[context]);
}

/** Effective upload limits for one context (stored values over defaults). */
export async function getUploadLimits(context: UploadContext): Promise<UploadLimits> {
  return resolveUploadLimits(context, await getImagePolicy(context));
}

/**
 * Like `getUploadLimits`, but a failed settings read falls back to the
 * context defaults instead of failing the upload. The fallback is logged so
 * an admin's stricter limit being bypassed is never silent.
 */
export async function getUploadLimitsSafe(context: UploadContext): Promise<UploadLimits> {
  try {
    return await getUploadLimits(context);
  } catch (error) {
    logger.warn({ err: error, context }, "upload limits unavailable; using context defaults");
    return resolveUploadLimits(context, null);
  }
}
