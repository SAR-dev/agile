import { z } from "zod";
import { MAX_PROJECT_ICON_UPLOAD_BYTES } from "@/lib/projects/icons";

/**
 * Upload contexts, each with its own image processing policy. Kept in a
 * dependency-free module so client code (upload queue, schemas) can refer
 * to contexts without importing the server-side policy/DB layer.
 */
export const UPLOAD_CONTEXTS = ["ticket", "comment", "wiki", "project_icon", "feedback"] as const;
export type UploadContext = (typeof UPLOAD_CONTEXTS)[number];
export const uploadContextSchema = z.enum(UPLOAD_CONTEXTS);

export function isUploadContext(value: string | null | undefined): value is UploadContext {
  return value !== null && value !== undefined && (UPLOAD_CONTEXTS as readonly string[]).includes(value);
}

/** Hard sanity ceiling for any single upload, independent of admin settings. */
export const ABSOLUTE_MAX_FILE_SIZE_BYTES = 1024 * 1024 * 1024;

/**
 * Per-context upload limits used when an admin has not stored values for a
 * context. Sizes preserve the historical defaults (25 MB files, 256 KB
 * icons); counts are per target (per ticket / per comment / per wiki page).
 */
export const UPLOAD_LIMIT_DEFAULTS: Record<UploadContext, { maxFileSizeBytes: number; maxFiles: number }> = {
  ticket: { maxFileSizeBytes: 25 * 1024 * 1024, maxFiles: 25 },
  comment: { maxFileSizeBytes: 25 * 1024 * 1024, maxFiles: 10 },
  wiki: { maxFileSizeBytes: 25 * 1024 * 1024, maxFiles: 25 },
  project_icon: { maxFileSizeBytes: 256 * 1024, maxFiles: 1 },
  // Photos per post or reply. Unlike the other contexts, 0 turns uploads off here.
  feedback: { maxFileSizeBytes: 5 * 1024 * 1024, maxFiles: 4 },
};

/**
 * `maxFileSizeBytes` applies to every file without a kind-specific limit (documents,
 * archives, text). Images, video and audio each have their own limit, which falls
 * back to `maxFileSizeBytes` when an admin has not set one.
 */
export type UploadLimits = {
  maxFileSizeBytes: number;
  maxFiles: number;
  maxImageBytes: number;
  maxVideoBytes: number;
  maxAudioBytes: number;
};

export type UploadKind = "image" | "video" | "audio" | "other";

export function uploadKindOf(mimeType: string): UploadKind {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("audio/")) return "audio";
  return "other";
}

/** The size limit that applies to a file of this MIME type. */
export function maxBytesForMimeType(limits: UploadLimits, mimeType: string): number {
  switch (uploadKindOf(mimeType)) {
    case "image":
      return limits.maxImageBytes;
    case "video":
      return limits.maxVideoBytes;
    case "audio":
      return limits.maxAudioBytes;
    case "other":
      return limits.maxFileSizeBytes;
  }
}

type StoredLimits = {
  maxFileSizeBytes?: number | null;
  maxImageBytes?: number | null;
  maxVideoBytes?: number | null;
  maxAudioBytes?: number | null;
  maxFiles?: number | null;
};

/** Stored policy values over the context defaults (`maxFiles: 0` = unlimited, except `feedback` where it means none). */
export function resolveUploadLimits(context: UploadContext, stored?: StoredLimits | null): UploadLimits {
  const defaults = UPLOAD_LIMIT_DEFAULTS[context];
  // Icons are decoded in memory and the request schema caps them, so a larger
  // stored value must never read back as a limit that uploads cannot honour.
  const ceiling = context === "project_icon" ? MAX_PROJECT_ICON_UPLOAD_BYTES : ABSOLUTE_MAX_FILE_SIZE_BYTES;
  const clamp = (value: number | null | undefined, fallback: number) =>
    Math.min(typeof value === "number" && value > 0 ? value : fallback, ceiling);
  const maxFileSizeBytes = clamp(stored?.maxFileSizeBytes, defaults.maxFileSizeBytes);
  const maxFiles = typeof stored?.maxFiles === "number" && stored.maxFiles >= 0 ? stored.maxFiles : defaults.maxFiles;
  // Icons only ever take images, and their single limit is the icon size, so the kind limits follow it.
  if (context === "project_icon") {
    return {
      maxFileSizeBytes,
      maxFiles,
      maxImageBytes: maxFileSizeBytes,
      maxVideoBytes: maxFileSizeBytes,
      maxAudioBytes: maxFileSizeBytes,
    };
  }
  return {
    maxFileSizeBytes,
    maxFiles,
    maxImageBytes: clamp(stored?.maxImageBytes, maxFileSizeBytes),
    maxVideoBytes: clamp(stored?.maxVideoBytes, maxFileSizeBytes),
    maxAudioBytes: clamp(stored?.maxAudioBytes, maxFileSizeBytes),
  };
}
