import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/index";
import { instanceSettings } from "@/db/schema/settings";
import { logger } from "@/lib/logger";

/**
 * Per-context video processing policies, stored instance-wide as the
 * `video_processing` settings row and edited by system admins on their own
 * page (separate from image processing). Every context defaults to `off`, so
 * uploads are unchanged until an admin opts a context in.
 */
export const VIDEO_PROCESSING_KEY = "video_processing";

export const VIDEO_CONTEXTS = ["issue", "comment", "wiki"] as const;
export type VideoContext = (typeof VIDEO_CONTEXTS)[number];
export const videoContextSchema = z.enum(VIDEO_CONTEXTS);

export function isVideoContext(value: string | null | undefined): value is VideoContext {
  return value !== null && value !== undefined && (VIDEO_CONTEXTS as readonly string[]).includes(value);
}

export const videoPresetSchema = z.enum(["ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow"]);

export const contextVideoPolicySchema = z.object({
  /** Where processing runs. Only `server` is implemented; `off` stores the file as uploaded. */
  runAt: z.enum(["off", "server"]).default("off"),
  /** Resize cap in pixels; 0 or null means no limit on that axis. Never upscales. */
  maxWidth: z.number().int().min(0).max(7680).nullable().default(null),
  maxHeight: z.number().int().min(0).max(4320).nullable().default(null),
  /** H.264 quality (CRF): lower is better quality and larger files. */
  crf: z.number().int().min(16).max(40).default(28),
  /** Encoder speed: slower presets compress better for the same quality. */
  preset: videoPresetSchema.default("veryfast"),
  /** Audio bitrate in kbps; 0 removes the audio track. */
  audioBitrateKbps: z.number().int().min(0).max(320).default(96),
  /** Skip files smaller than this many bytes. */
  minSizeBytes: z
    .number()
    .int()
    .min(0)
    .max(1024 * 1024 * 1024)
    .default(0),
  /** Keep the compressed result only when it is smaller than the original. */
  keepIfSmaller: z.boolean().default(true),
});
export type ContextVideoPolicy = z.infer<typeof contextVideoPolicySchema>;

const contextsSchema = z.object({
  issue: contextVideoPolicySchema.prefault({}),
  comment: contextVideoPolicySchema.prefault({}),
  wiki: contextVideoPolicySchema.prefault({}),
});

export const videoProcessingSettingsSchema = z.object({
  contexts: contextsSchema.prefault({}),
});
export type VideoProcessingSettings = z.infer<typeof videoProcessingSettingsSchema>;

/** Admin write schema; the read schema tolerates stored values, writes are validated first. */
export const videoSettingsWriteSchema = videoProcessingSettingsSchema;

export const DEFAULT_VIDEO_POLICY: ContextVideoPolicy = contextVideoPolicySchema.parse({});
export const DEFAULT_VIDEO_SETTINGS: VideoProcessingSettings = videoProcessingSettingsSchema.parse({});

const CACHE_TTL_MS = 30_000;
let cache: { settings: VideoProcessingSettings; expiresAt: number } | null = null;

/** Drop the in-process cache (called after an admin saves new settings). */
export function invalidateVideoPolicyCache(): void {
  cache = null;
}

/** The stored settings, validated; defaults when the row is absent or invalid. */
export async function getVideoSettings(): Promise<VideoProcessingSettings> {
  if (cache && cache.expiresAt > Date.now()) return cache.settings;
  const [row] = await db
    .select({ value: instanceSettings.value })
    .from(instanceSettings)
    .where(eq(instanceSettings.key, VIDEO_PROCESSING_KEY))
    .limit(1);
  let settings = DEFAULT_VIDEO_SETTINGS;
  if (row) {
    const parsed = videoProcessingSettingsSchema.safeParse(row.value);
    if (parsed.success) {
      settings = parsed.data;
    } else {
      logger.warn({ err: parsed.error }, "stored video processing settings are invalid; using defaults");
    }
  }
  cache = { settings, expiresAt: Date.now() + CACHE_TTL_MS };
  return settings;
}

/** The effective processing policy for one upload context. */
export async function getVideoPolicy(context: VideoContext): Promise<ContextVideoPolicy> {
  const settings = await getVideoSettings();
  return settings.contexts[context];
}

/** Like `getVideoPolicy`, but a failed settings read falls back to the defaults instead of failing the upload. */
export async function getVideoPolicySafe(context: VideoContext): Promise<ContextVideoPolicy> {
  try {
    return await getVideoPolicy(context);
  } catch (error) {
    logger.warn({ err: error, context }, "video processing settings unavailable; using defaults");
    return DEFAULT_VIDEO_POLICY;
  }
}
