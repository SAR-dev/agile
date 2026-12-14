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

/**
 * Only raster images may be served `inline`. SVG (and anything else XML-based that
 * answers as `image/*`) can carry script, and a download response cannot execute it,
 * so it is always sent as an attachment.
 */
export function isInlineSafe(mimeType: string): boolean {
  if (!mimeType.startsWith("image/")) return false;
  return mimeType !== "image/svg+xml" && !mimeType.endsWith("+svg");
}

export function sanitizeName(name: string): string {
  const base = name.replace(/[/\\]/g, "_").slice(-120);
  return base.replace(/[^\w.\-+ ]/g, "_") || "file";
}
