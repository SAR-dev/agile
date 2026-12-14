import { z } from "zod";
import { MAX_PROJECT_ICON_UPLOAD_BYTES } from "@/lib/projects/icons";

/**
 * Upload contexts, each with its own image processing policy. Kept in a
 * dependency-free module so client code (upload queue, schemas) can refer
 * to contexts without importing the server-side policy/DB layer.
 */
export const UPLOAD_CONTEXTS = ["issue", "comment", "wiki", "project_icon"] as const;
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
 * icons); counts are per target (per issue / per comment / per wiki page).
 */
export const UPLOAD_LIMIT_DEFAULTS: Record<UploadContext, { maxFileSizeBytes: number; maxFiles: number }> = {
  issue: { maxFileSizeBytes: 25 * 1024 * 1024, maxFiles: 25 },
  comment: { maxFileSizeBytes: 25 * 1024 * 1024, maxFiles: 10 },
  wiki: { maxFileSizeBytes: 25 * 1024 * 1024, maxFiles: 25 },
  project_icon: { maxFileSizeBytes: 256 * 1024, maxFiles: 1 },
};

export type UploadLimits = { maxFileSizeBytes: number; maxFiles: number };

/** Stored policy values over the context defaults (`maxFiles: 0` = unlimited). */
export function resolveUploadLimits(
  context: UploadContext,
  stored?: { maxFileSizeBytes?: number | null; maxFiles?: number | null } | null,
): UploadLimits {
  const defaults = UPLOAD_LIMIT_DEFAULTS[context];
  // Icons are decoded in memory and the request schema caps them, so a larger
  // stored value must never read back as a limit that uploads cannot honour.
  const ceiling = context === "project_icon" ? MAX_PROJECT_ICON_UPLOAD_BYTES : ABSOLUTE_MAX_FILE_SIZE_BYTES;
  return {
    maxFileSizeBytes: Math.min(
      typeof stored?.maxFileSizeBytes === "number" && stored.maxFileSizeBytes > 0 ? stored.maxFileSizeBytes : defaults.maxFileSizeBytes,
      ceiling,
    ),
    maxFiles: typeof stored?.maxFiles === "number" && stored.maxFiles >= 0 ? stored.maxFiles : defaults.maxFiles,
  };
}
