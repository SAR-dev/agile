import "server-only";

import sharp from "sharp";

/**
 * Image thumbnail variant stored next to the original object. The key is
 * derived (original key + suffix) so no schema column is needed; the
 * download route serves it for ?thumb=1 and falls back to the original
 * when no thumbnail exists (older rows, generation failures).
 */
export function thumbKeyFor(storageKey: string): string {
  return `${storageKey}.thumb.webp`;
}

/** Raster types worth thumbnailling (svg is rezisable already; gif keeps animation in the original). */
export function isThumbnailableMime(mimeType: string): boolean {
  return mimeType.startsWith("image/") && mimeType !== "image/svg+xml" && mimeType !== "image/gif";
}

/** Downsized WebP (max 640px wide, EXIF-orientated) for list/board rendering. */
export async function makeThumbnail(imageBytes: Buffer): Promise<Buffer> {
  return sharp(imageBytes).rotate().resize({ width: 640, withoutEnlargement: true }).webp({ quality: 75 }).toBuffer();
}
