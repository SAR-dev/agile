import "server-only";

import sharp from "sharp";
import type { ContextImagePolicy } from "./policy";

/**
 * Server-side image re-encoding for one upload context's effective policy.
 * Pure bytes-in/bytes-out (no storage, no DB) so the admin test panel and
 * the upload pipeline share exactly one implementation.
 *
 * Returns null for "keep the original": policy off or not server-run,
 * unsupported/animated input, below the size threshold, nothing to change,
 * or a result that is not smaller when keepIfSmaller is set. SVG and GIF
 * are never touched — SVG is already vector and GIF would lose animation.
 */

export type ProcessedImage = { bytes: Buffer; mimeType: string; extension: string };

/** Hard cap on decoded pixels, independent of the (25 MB) byte cap. */
const MAX_INPUT_PIXELS = 60_000_000;

const PROCESSABLE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);

const EXTENSION_BY_FORMAT: Record<string, string> = { jpeg: "jpg", png: "png", webp: "webp", avif: "avif" };
const MIME_BY_FORMAT: Record<string, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
};

export async function processImage(bytes: Buffer, mimeType: string, policy: ContextImagePolicy): Promise<ProcessedImage | null> {
  if (policy.runAt !== "server") return null;
  if (!PROCESSABLE_MIMES.has(mimeType)) return null;
  if (bytes.length === 0 || bytes.length < policy.minSizeBytes) return null;

  const input = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS });
  const metadata = await input.metadata();
  // Animated images (multiple pages/frames) keep their original bytes.
  if (metadata.pages && metadata.pages > 1) return null;

  const inputFormat = metadata.format;
  if (!inputFormat || !(inputFormat in EXTENSION_BY_FORMAT)) return null;

  let desiredFormat = policy.format === "keep" ? inputFormat : policy.format;
  // PNG screenshots lose text legibility under lossy conversion; preserve
  // mode keeps them PNG (resize/strip can still re-encode losslessly).
  if (inputFormat === "png" && desiredFormat !== "png" && policy.pngMode === "preserve") {
    desiredFormat = "png";
  }

  const maxEdge = policy.maxLongEdge && policy.maxLongEdge > 0 ? policy.maxLongEdge : null;
  // EXIF orientation >= 5 swaps the axes; account for it before deciding
  // whether the resize is a no-op (rotate() below applies the correction).
  const swapped = (metadata.orientation ?? 1) >= 5;
  const width = swapped ? metadata.height : metadata.width;
  const height = swapped ? metadata.width : metadata.height;
  const needsResize = maxEdge !== null && ((width ?? 0) > maxEdge || (height ?? 0) > maxEdge);

  if (desiredFormat === inputFormat && !needsResize && !policy.stripMetadata) return null;

  let pipeline = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS }).rotate();
  if (needsResize && maxEdge) {
    pipeline = pipeline.resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true });
  }
  // Re-encoding drops EXIF/GPS by default (sharp only carries metadata when
  // withMetadata() is called), so stripMetadata needs no extra work.
  if (desiredFormat === "webp") {
    pipeline = pipeline.webp({ quality: policy.quality });
  } else if (desiredFormat === "avif") {
    pipeline = pipeline.avif({ quality: policy.quality, effort: 4 });
  } else if (desiredFormat === "jpeg") {
    pipeline = pipeline.flatten({ background: "#ffffff" }).jpeg({ quality: policy.quality });
  } else {
    pipeline = pipeline.png();
  }

  const output = await pipeline.toBuffer();
  if (policy.keepIfSmaller && output.length >= bytes.length) return null;
  return { bytes: output, mimeType: MIME_BY_FORMAT[desiredFormat] ?? mimeType, extension: EXTENSION_BY_FORMAT[desiredFormat] ?? "bin" };
}
