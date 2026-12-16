import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { describe, expect, it } from "vitest";
import { contextVideoPolicySchema } from "@/lib/videos/policy";
import { processVideo, scaleFilter, videoArgs } from "@/lib/videos/process";

const policy = (partial: Record<string, unknown> = {}) => contextVideoPolicySchema.parse({ runAt: "server", ...partial });

describe("video processing", () => {
  it("caps each axis without upscaling, keeping the aspect ratio", () => {
    expect(scaleFilter({ maxWidth: 640, maxHeight: 480 })).toBe(
      "scale=w='min(640,iw)':h='min(480,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
    );
    expect(scaleFilter({ maxWidth: 640, maxHeight: null })).toBe("scale=w='min(640,iw)':h=-2");
    expect(scaleFilter({ maxWidth: 0, maxHeight: 480 })).toBe("scale=w=-2:h='min(480,ih)'");
    expect(scaleFilter({ maxWidth: 0, maxHeight: 0 })).toBeNull();
  });

  it("builds one H.264/AAC pass with the configured quality and audio", () => {
    const args = videoArgs("in.mp4", "out.mp4", policy({ maxWidth: 320, crf: 30, audioBitrateKbps: 64 }));
    expect(args).toContain("libx264");
    expect(args[args.indexOf("-crf") + 1]).toBe("30");
    expect(args[args.indexOf("-b:a") + 1]).toBe("64k");
    expect(args[args.indexOf("-vf") + 1]).toContain("min(320,iw)");
    expect(videoArgs("in.mp4", "out.mp4", policy({ audioBitrateKbps: 0 }))).toContain("-an");
  });

  it("skips when off, for non-video files, and below the size threshold", async () => {
    const bytes = Buffer.from("not a video");
    expect(await processVideo(bytes, "video/mp4", policy({ runAt: "off" }))).toBeNull();
    expect(await processVideo(bytes, "image/png", policy())).toBeNull();
    expect(await processVideo(bytes, "video/mp4", policy({ minSizeBytes: 1024 }))).toBeNull();
  });

  it("resizes and compresses a real video into a smaller MP4", async () => {
    if (!ffmpegPath) throw new Error("ffmpeg binary is missing");
    const dir = await mkdtemp(join(tmpdir(), "agile-video-test-"));
    try {
      const source = join(dir, "source.mp4");
      execFileSync(ffmpegPath, [
        "-y",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "testsrc=size=640x480:rate=30",
        "-t",
        "1",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "10",
        "-pix_fmt",
        "yuv420p",
        source,
      ]);
      const { readFile } = await import("node:fs/promises");
      const input = await readFile(source);
      const processed = await processVideo(input, "video/mp4", policy({ maxWidth: 160, maxHeight: 120, crf: 35, keepIfSmaller: false }));
      expect(processed).not.toBeNull();
      expect(processed?.mimeType).toBe("video/mp4");
      expect(processed?.bytes.length).toBeLessThan(input.length);
      // An MP4 starts with a box header whose type is "ftyp" within the first bytes.
      expect(processed?.bytes.subarray(0, 32).includes(Buffer.from("ftyp"))).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
