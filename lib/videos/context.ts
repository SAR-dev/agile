import { z } from "zod";

/**
 * Client-safe half of the video processing settings: constants, schemas,
 * types and defaults only. `lib/videos/policy.ts` adds the database-backed
 * readers on top of this; client components must import from here so the
 * admin page never pulls `db` into the browser bundle.
 */

export const VIDEO_PROCESSING_KEY = "video_processing";

export const VIDEO_CONTEXTS = ["ticket", "comment", "wiki"] as const;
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
  ticket: contextVideoPolicySchema.prefault({}),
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
