import "server-only";
import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";
import { CHAT_IMAGE_MIME_TYPES, MAX_CHAT_IMAGE_SIDE } from "./chat-file-limits";

/** Hard cap on decoded pixels, independent of the byte cap. */
const MAX_INPUT_PIXELS = 60_000_000;

/**
 * Re-encodes an uploaded image: turned upright, at most MAX_CHAT_IMAGE_SIDE on its longest side, and
 * without metadata (sharp writes none unless asked). Null when the bytes are not a readable PNG,
 * JPEG or WebP.
 */
export async function prepareChatImage(bytes: Buffer): Promise<{ bytes: Buffer; mimeType: string } | null> {
  const mimeType = (await fileTypeFromBuffer(bytes))?.mime;
  if (!mimeType || !CHAT_IMAGE_MIME_TYPES.includes(mimeType)) return null;
  try {
    const resized = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({ width: MAX_CHAT_IMAGE_SIDE, height: MAX_CHAT_IMAGE_SIDE, fit: "inside", withoutEnlargement: true });
    // With no format chosen, sharp writes the input format.
    return { bytes: await resized.toBuffer(), mimeType };
  } catch {
    return null;
  }
}
