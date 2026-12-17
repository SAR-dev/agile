import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { instanceSettings } from "@/db/schema/settings";
import { logger } from "@/lib/logger";
import {
  type ContextVideoPolicy,
  DEFAULT_VIDEO_POLICY,
  DEFAULT_VIDEO_SETTINGS,
  VIDEO_PROCESSING_KEY,
  type VideoContext,
  type VideoProcessingSettings,
  videoProcessingSettingsSchema,
} from "./context";

/**
 * Per-context video processing policies, stored instance-wide as the
 * `video_processing` settings row and edited by system admins on their own
 * page (separate from image processing). Every context defaults to `off`, so
 * uploads are unchanged until an admin opts a context in.
 *
 * The schemas, types and defaults live in `./context` (client-safe); this
 * module adds the database-backed readers and re-exports them so existing
 * server imports keep working.
 */
export * from "./context";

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
