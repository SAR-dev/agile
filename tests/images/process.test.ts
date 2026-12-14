import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { contextImagePolicySchema, resolveContextPolicy } from "@/lib/images/policy";
import { processImage } from "@/lib/images/process";

async function jpegPhoto(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 128, g: 128, b: 128, alpha: 1 },
      noise: { type: "gaussian", mean: 128, sigma: 40 },
    },
  })
    .jpeg({ quality: 95 })
    .toBuffer();
}

async function pngPhoto(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 128, g: 128, b: 128, alpha: 1 },
      noise: { type: "gaussian", mean: 128, sigma: 40 },
    },
  })
    .png()
    .toBuffer();
}

const serverCustom = (overrides: Record<string, unknown> = {}) =>
  resolveContextPolicy(contextImagePolicySchema.parse({ runAt: "server", preset: "custom", ...overrides }));

const GIF_1x1 = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

describe("processImage", () => {
  it("returns null when the policy is off or not server-run", async () => {
    const bytes = await jpegPhoto(32, 32);
    expect(await processImage(bytes, "image/jpeg", resolveContextPolicy(contextImagePolicySchema.parse({})))).toBeNull();
    expect(
      await processImage(
        bytes,
        "image/jpeg",
        resolveContextPolicy(contextImagePolicySchema.parse({ runAt: "browser", preset: "balanced" })),
      ),
    ).toBeNull();
  });

  it("resizes and converts a JPEG to WebP", async () => {
    const bytes = await jpegPhoto(400, 200);
    const out = await processImage(bytes, "image/jpeg", serverCustom({ format: "webp", quality: 60, maxLongEdge: 100 }));
    expect(out).not.toBeNull();
    expect(out?.mimeType).toBe("image/webp");
    expect(out?.extension).toBe("webp");
    const meta = await sharp(out?.bytes ?? Buffer.alloc(0)).metadata();
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(100);
  });

  it("strips metadata when re-encoding", async () => {
    const withExif = await sharp(await jpegPhoto(64, 64))
      .withMetadata({ orientation: 1 })
      .jpeg()
      .toBuffer();
    const before = await sharp(withExif).metadata();
    expect(before.exif).toBeTruthy();
    const out = await processImage(withExif, "image/jpeg", serverCustom({ format: "jpeg", quality: 80, stripMetadata: true }));
    expect(out).not.toBeNull();
    const after = await sharp(out?.bytes ?? Buffer.alloc(0)).metadata();
    expect(after.exif).toBeFalsy();
  });

  it("preserves PNG format under pngMode preserve even when WebP is chosen", async () => {
    const bytes = await pngPhoto(300, 300);
    const out = await processImage(bytes, "image/png", serverCustom({ format: "webp", quality: 50, maxLongEdge: 80, pngMode: "preserve" }));
    // Resize still applies, losslessly, as PNG.
    expect(out?.mimeType).toBe("image/png");
    const meta = await sharp(out?.bytes ?? Buffer.alloc(0)).metadata();
    expect(meta.width).toBe(80);
  });

  it("converts PNG when pngMode is convert", async () => {
    const bytes = await pngPhoto(64, 64);
    const out = await processImage(bytes, "image/png", serverCustom({ format: "webp", quality: 50, pngMode: "convert" }));
    expect(out?.mimeType).toBe("image/webp");
  });

  it("skips SVG and GIF inputs unchanged", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>');
    expect(await processImage(svg, "image/svg+xml", serverCustom({ format: "webp" }))).toBeNull();
    expect(await processImage(GIF_1x1, "image/gif", serverCustom({ format: "webp" }))).toBeNull();
  });

  it("skips files below the size threshold", async () => {
    const bytes = await jpegPhoto(16, 16);
    expect(await processImage(bytes, "image/jpeg", serverCustom({ format: "webp", minSizeBytes: bytes.length + 1 }))).toBeNull();
  });

  it("keeps the original when the result is not smaller", async () => {
    const bytes = await pngPhoto(24, 24);
    // A tiny already-tiny PNG re-encoded as PNG cannot shrink.
    const out = await processImage(bytes, "image/png", serverCustom({ format: "keep", stripMetadata: true, keepIfSmaller: true }));
    if (out) expect(out.bytes.length).toBeLessThan(bytes.length);
  });

  it("does nothing when there is nothing to change", async () => {
    const bytes = await jpegPhoto(32, 32);
    expect(await processImage(bytes, "image/jpeg", serverCustom({ format: "keep", stripMetadata: false }))).toBeNull();
  });
});
