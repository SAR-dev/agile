export function extension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

/** The same name with its extension swapped (used after server-side image processing changes the format). */
export function replaceExtension(name: string, newExtension: string): string {
  const dot = name.lastIndexOf(".");
  const stem = dot === -1 ? name : name.slice(0, dot);
  return `${stem}.${newExtension}`;
}

export function fileKind(mimeType: string): "image" | "document" | "archive" {
  if (mimeType.startsWith("image/")) return "image";
  if (/zip|compressed|x-tar|gzip|archive/.test(mimeType)) return "archive";
  return "document";
}

/** Container formats browsers play natively; none of them can carry script. */
const INLINE_VIDEO_MIME_TYPES = new Set(["video/mp4", "video/webm", "video/ogg", "video/quicktime"]);

/** Audio containers browsers play natively (MediaRecorder output is WebM/Opus or MP4). */
const INLINE_AUDIO_MIME_TYPES = new Set(["audio/mpeg", "audio/mp4", "audio/webm", "audio/ogg", "audio/wav", "audio/x-wav", "audio/aac"]);

/**
 * Only raster images and the common playable video and audio containers may be served `inline`.
 * SVG (and anything else XML-based that answers as `image/*`) can carry script, and a
 * download response cannot execute it, so it is always sent as an attachment. Other
 * video types (AVI, MKV, …) stay attachments: the player falls back to a download link.
 */
export function isInlineSafe(mimeType: string): boolean {
  if (INLINE_VIDEO_MIME_TYPES.has(mimeType) || INLINE_AUDIO_MIME_TYPES.has(mimeType)) return true;
  if (!mimeType.startsWith("image/")) return false;
  return mimeType !== "image/svg+xml" && !mimeType.endsWith("+svg");
}

export function sanitizeName(name: string): string {
  const base = name.replace(/[/\\]/g, "_").slice(-120);
  return base.replace(/[^\w.\-+ ]/g, "_") || "file";
}
