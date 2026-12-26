import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { contextVideoPolicySchema } from "@/lib/videos/policy";
import { compressStoredVideo } from "@/lib/videos/stored";

/**
 * The storage layer is replaced by file-based fakes. `fetchObject` and `putObject`
 * (which buffer a whole object) are wired to throw, so these tests fail if the
 * video path ever goes back to holding a video in memory.
 */
const storage = vi.hoisted(() => ({
  objects: new Map<string, string>(),
  uploads: [] as Array<{ key: string; path: string; contentType: string; size: number; existed: boolean }>,
  downloadedTo: [] as string[],
}));

vi.mock("@/lib/storage/s3", async () => {
  const { copyFile, stat } = await import("node:fs/promises");
  return {
    downloadObjectToFile: async (key: string, path: string) => {
      const source = storage.objects.get(key);
      if (!source) throw new Error(`no such object: ${key}`);
      storage.downloadedTo.push(path);
      await copyFile(source, path);
    },
    uploadObjectFromFile: async (key: string, path: string, contentType: string) => {
      storage.uploads.push({ key, path, contentType, size: (await stat(path)).size, existed: storage.objects.has(key) });
    },
    fetchObject: () => {
      throw new Error("fetchObject buffers the whole object; video must be streamed");
    },
    putObject: () => {
      throw new Error("putObject buffers the whole object; video must be streamed");
    },
  };
});

const policy = (partial: Record<string, unknown> = {}) => contextVideoPolicySchema.parse({ runAt: "server", ...partial });

describe("compressStoredVideo", () => {
  let dir: string;
  let video: string;
  let before: string[];

  const tempDirs = async () =>
    (await readdir(tmpdir())).filter((name) => name.startsWith("agile-video-") && !name.startsWith("agile-video-test-"));

  beforeAll(async () => {
    if (!ffmpegPath) throw new Error("ffmpeg binary is missing");
    dir = await mkdtemp(join(tmpdir(), "agile-video-test-"));
    video = join(dir, "source.mp4");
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
      video,
    ]);
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    storage.objects.clear();
    storage.uploads.length = 0;
    storage.downloadedTo.length = 0;
    storage.objects.set("ws/ticket/clip.mp4", video);
    before = await tempDirs();
  });

  const run = async (overrides: Partial<Parameters<typeof compressStoredVideo>[0]> = {}) =>
    compressStoredVideo({
      sourceKey: "ws/ticket/clip.mp4",
      targetKey: "ws/ticket/clip.encoded.mp4",
      mimeType: "video/mp4",
      sizeBytes: (await stat(video)).size,
      policy: policy({ maxWidth: 160, maxHeight: 120, crf: 35, keepIfSmaller: false }),
      maxBytes: 25 * 1024 * 1024,
      ...overrides,
    });

  it("streams the source to disk, encodes, and uploads the result from a file", async () => {
    const outcome = await run();
    expect(outcome.kind).toBe("processed");
    if (outcome.kind !== "processed") return;
    expect(outcome.storageKey).toBe("ws/ticket/clip.encoded.mp4");
    expect(outcome.mimeType).toBe("video/mp4");
    expect(storage.downloadedTo).toHaveLength(1);
    expect(storage.uploads).toHaveLength(1);
    expect(storage.uploads[0]).toMatchObject({ key: "ws/ticket/clip.encoded.mp4", contentType: "video/mp4", size: outcome.sizeBytes });
    expect(outcome.sizeBytes).toBeLessThan((await stat(video)).size);
  }, 60_000);

  it("does not touch storage for files that need no processing", async () => {
    expect(await run({ policy: policy({ runAt: "off" }) })).toEqual({ kind: "kept_original", reason: "disabled" });
    expect(await run({ mimeType: "image/png" })).toEqual({ kind: "kept_original", reason: "not_video" });
    expect(await run({ policy: policy({ minSizeBytes: 1024 * 1024 * 1024 }) })).toEqual({
      kind: "kept_original",
      reason: "below_threshold",
    });
    expect(storage.downloadedTo).toHaveLength(0);
    expect(storage.uploads).toHaveLength(0);
  });

  it("uploads nothing when the original is kept", async () => {
    // No dimension limit, so the original fits; a 1 byte upload limit makes any result too large.
    const outcome = await run({ policy: policy({ crf: 16, keepIfSmaller: false }), maxBytes: 1 });
    expect(outcome).toEqual({ kind: "kept_original", reason: "exceeds_byte_limit" });
    expect(storage.downloadedTo).toHaveLength(1);
    expect(storage.uploads).toHaveLength(0);
  }, 60_000);

  it("removes its temp directory on success, when the original is kept, and on failure", async () => {
    await run();
    await run({ maxBytes: 1 });
    storage.objects.delete("ws/ticket/clip.mp4");
    await expect(run()).rejects.toThrow("no such object");
    expect(await tempDirs()).toEqual(before);
  }, 60_000);
});
