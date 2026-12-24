import "server-only";

import sharp from "sharp";
import type { ContextImagePolicy } from "@/lib/images/policy";
import { type ProcessedImage, processImage } from "@/lib/images/process";

const MAX_INPUT_PIXELS = 60_000_000;

/**
 * The shared processing step, plus one guarantee it does not give: with
 * `stripMetadata` on, location and camera data are removed even when it keeps the
 * original (compression off, result not smaller, animated WebP). GIFs are left
 * alone. Returns null to keep the uploaded bytes; throws if they cannot be read,
 * so an unstripped photo is never stored by accident.
 */
export async function sanitizePhoto(bytes: Buffer, mimeType: string, policy: ContextImagePolicy): Promise<ProcessedImage | null> {
  if (mimeType === "image/gif") return null;
  const processed = await processImage(bytes, mimeType, policy);
  if (processed || !policy.stripMetadata) return processed;

  // sharp writes no metadata unless asked to, so re-encoding is the strip.
  const input = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, animated: mimeType === "image/webp" });
  const animated = ((await input.metadata()).pages ?? 1) > 1;
  // EXIF orientation must be applied before it is dropped (not supported for animations).
  const pipeline = animated ? input : input.rotate();
  const { quality } = policy;
  if (mimeType === "image/jpeg") return { bytes: await pipeline.jpeg({ quality }).toBuffer(), mimeType, extension: "jpg" };
  if (mimeType === "image/png") return { bytes: await pipeline.png().toBuffer(), mimeType, extension: "png" };
  return { bytes: await pipeline.webp({ quality }).toBuffer(), mimeType: "image/webp", extension: "webp" };
}
