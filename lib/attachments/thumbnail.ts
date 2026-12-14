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

/** Downsized WebP (EXIF-orientated) for list/board rendering. Defaults match the historical 640px/q75. */
export async function makeThumbnail(imageBytes: Buffer, options: { width?: number; quality?: number } = {}): Promise<Buffer> {
  const width = options.width && options.width > 0 ? options.width : 640;
  const quality = options.quality && options.quality >= 1 && options.quality <= 100 ? options.quality : 75;
  return sharp(imageBytes).rotate().resize({ width, withoutEnlargement: true }).webp({ quality }).toBuffer();
}
