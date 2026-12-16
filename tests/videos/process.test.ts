import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contextVideoPolicySchema } from "@/lib/videos/policy";
import { createLimiter, processVideo, scaleFilter, videoArgs } from "@/lib/videos/process";

const policy = (partial: Record<string, unknown> = {}) => contextVideoPolicySchema.parse({ runAt: "server", ...partial });

function ffmpeg(args: string[]): void {
  if (!ffmpegPath) throw new Error("ffmpeg binary is missing");
  execFileSync(ffmpegPath, ["-y", "-loglevel", "error", ...args]);
}

/** ffmpeg prints the stream list on stderr when asked to read a file without an output. */
function probe(file: string): string {
  if (!ffmpegPath) throw new Error("ffmpeg binary is missing");
  return spawnSync(ffmpegPath, ["-hide_banner", "-i", file], { encoding: "utf8" }).stderr;
}

function videoSize(file: string): { width: number; height: number } {
  const match = probe(file).match(/Video:.*?, (\d{2,5})x(\d{2,5})[ ,]/);
  if (!match) throw new Error("no video stream in output");
  return { width: Number(match[1]), height: Number(match[2]) };
}

const audioTracks = (file: string) => (probe(file).match(/Audio:/g) ?? []).length;

describe("video processing", () => {
  let dir: string;
  let counter = 0;
  /** Writes `bytes` to a numbered file in the scratch directory so ffmpeg can probe it. */
  const store = async (bytes: Buffer) => {
    const file = join(dir, `out-${counter++}.mp4`);
    await writeFile(file, bytes);
    return file;
  };
  const source = (name: string, args: string[]) => {
    const file = join(dir, name);
    ffmpeg([...args, file]);
    return file;
  };

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "agile-video-test-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("caps each axis without upscaling, keeping the aspect ratio and even sizes", () => {
    expect(scaleFilter({ maxWidth: 640, maxHeight: 480 })).toBe(
      "scale=w='min(640,iw)':h='min(480,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
    );
    expect(scaleFilter({ maxWidth: 640, maxHeight: null })).toBe("scale=w='trunc(min(640,iw)/2)*2':h=-2");
    expect(scaleFilter({ maxWidth: 0, maxHeight: 480 })).toBe("scale=w=-2:h='trunc(min(480,ih)/2)*2'");
  });

  it("still evens the size when no maximum is set", () => {
    expect(scaleFilter({ maxWidth: 0, maxHeight: 0 })).toBe("scale=w='trunc(iw/2)*2':h='trunc(ih/2)*2'");
    expect(scaleFilter({ maxWidth: null, maxHeight: null })).toBe("scale=w='trunc(iw/2)*2':h='trunc(ih/2)*2'");
  });

  it("builds one H.264/AAC pass with the configured quality and audio", () => {
    const args = videoArgs("in.mp4", "out.mp4", policy({ maxWidth: 320, crf: 30, audioBitrateKbps: 64 }));
    expect(args).toContain("libx264");
    expect(args[args.indexOf("-crf") + 1]).toBe("30");
    expect(args[args.indexOf("-b:a") + 1]).toBe("64k");
    expect(args[args.indexOf("-vf") + 1]).toContain("min(320,iw)");
    expect(videoArgs("in.mp4", "out.mp4", policy({ audioBitrateKbps: 0 }))).toContain("-an");
  });

  it("always scales, never reads stdin, keeps one audio track and strips metadata", () => {
    const args = videoArgs("in.mp4", "out.mp4", policy());
    expect(args[0]).toBe("-nostdin");
    expect(args).toContain("-vf");
    expect(args[args.indexOf("-vf") + 1]).toContain("trunc(iw/2)*2");
    expect(args).toContain("0:a:0?");
    expect(args[args.indexOf("-map_metadata") + 1]).toBe("-1");
    expect(args[args.indexOf("-map_chapters") + 1]).toBe("-1");
    expect(args.at(-1)).toBe("out.mp4");
  });

  it("skips when off, for non-video files, and below the size threshold", async () => {
    const bytes = Buffer.from("not a video");
    expect(await processVideo(bytes, "video/mp4", policy({ runAt: "off" }))).toBeNull();
    expect(await processVideo(bytes, "image/png", policy())).toBeNull();
    expect(await processVideo(bytes, "video/mp4", policy({ minSizeBytes: 1024 }))).toBeNull();
  });

  it("resizes and compresses a real video into a smaller MP4", async () => {
    const file = source("even.mp4", [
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
    ]);
    const input = await readFile(file);
    const processed = await processVideo(input, "video/mp4", policy({ maxWidth: 160, maxHeight: 120, crf: 35, keepIfSmaller: false }));
    expect(processed).not.toBeNull();
    expect(processed?.mimeType).toBe("video/mp4");
    expect(processed?.bytes.length).toBeLessThan(input.length);
    // An MP4 starts with a box header whose type is "ftyp" within the first bytes.
    expect(processed?.bytes.subarray(0, 32).includes(Buffer.from("ftyp"))).toBe(true);
    const size = videoSize(await store(processed?.bytes ?? Buffer.alloc(0)));
    expect(size).toEqual({ width: 160, height: 120 });
  }, 60_000);

  describe("odd source sizes", () => {
    // A 641x481 yuv444p source: libx264/yuv420p cannot encode odd dimensions without an even-size filter.
    const oddSource = () =>
      source("odd.mp4", [
        "-f",
        "lavfi",
        "-i",
        "testsrc=size=641x481:rate=30",
        "-t",
        "1",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv444p",
      ]);

    it.each([
      ["no maximum", {}],
      ["a width-only maximum above the source", { maxWidth: 1280 }],
      ["an odd width-only maximum", { maxWidth: 641 }],
      ["a height-only maximum", { maxHeight: 481 }],
      ["odd maximums on both axes", { maxWidth: 641, maxHeight: 481 }],
    ])(
      "encodes with %s",
      async (_label, limits) => {
        const input = await readFile(oddSource());
        const processed = await processVideo(input, "video/mp4", policy({ ...limits, keepIfSmaller: false }));
        expect(processed).not.toBeNull();
        const { width, height } = videoSize(await store(processed?.bytes ?? Buffer.alloc(0)));
        expect(width % 2).toBe(0);
        expect(height % 2).toBe(0);
        expect(width).toBeLessThanOrEqual(641);
        expect(height).toBeLessThanOrEqual(481);
      },
      60_000,
    );
  });

  it("leaves a file without a video track alone", async () => {
    // Audio recordings are sniffed as video/webm or video/mp4, so they reach processVideo.
    const file = source("audio-only.mp4", ["-f", "lavfi", "-i", "sine=frequency=440", "-t", "1", "-c:a", "aac"]);
    expect(await processVideo(await readFile(file), "video/mp4", policy({ keepIfSmaller: false }))).toBeNull();
  }, 60_000);

  it("keeps only the first audio track", async () => {
    const file = source("two-audio.mp4", [
      "-f",
      "lavfi",
      "-i",
      "testsrc=size=320x240:rate=30",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=880",
      "-map",
      "0:v",
      "-map",
      "1:a",
      "-map",
      "2:a",
      "-t",
      "1",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
    ]);
    expect(audioTracks(file)).toBe(2);
    const processed = await processVideo(await readFile(file), "video/mp4", policy({ keepIfSmaller: false }));
    expect(processed).not.toBeNull();
    expect(audioTracks(await store(processed?.bytes ?? Buffer.alloc(0)))).toBe(1);
  }, 60_000);

  it("removes container metadata such as titles and location tags", async () => {
    const file = source("tagged.mp4", [
      "-f",
      "lavfi",
      "-i",
      "testsrc=size=320x240:rate=30",
      "-t",
      "1",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-pix_fmt",
      "yuv420p",
      "-metadata",
      "title=SECRETTITLE",
      "-metadata",
      "location=+35.6586+139.7454/",
    ]);
    const input = await readFile(file);
    expect(input.includes(Buffer.from("SECRETTITLE"))).toBe(true);
    const processed = await processVideo(input, "video/mp4", policy({ keepIfSmaller: false }));
    expect(processed).not.toBeNull();
    expect(processed?.bytes.includes(Buffer.from("SECRETTITLE"))).toBe(false);
    expect(processed?.bytes.includes(Buffer.from("+35.6586"))).toBe(false);
  }, 60_000);

  it("keeps the original when the result is not smaller and keepIfSmaller is set", async () => {
    // A tiny, heavily compressed clip grows when re-encoded at high quality.
    const file = source("tiny.mp4", [
      "-f",
      "lavfi",
      "-i",
      "testsrc=size=64x64:rate=5",
      "-t",
      "0.4",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "51",
      "-pix_fmt",
      "yuv420p",
    ]);
    const input = await readFile(file);
    expect(await processVideo(input, "video/mp4", policy({ crf: 16, keepIfSmaller: true }))).toBeNull();
    expect(await processVideo(input, "video/mp4", policy({ crf: 16, keepIfSmaller: false }))).not.toBeNull();
  }, 60_000);

  describe("encode limiter", () => {
    it("never runs more tasks at once than its limit", async () => {
      const limit = createLimiter(2);
      let active = 0;
      let peak = 0;
      const task = async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 10));
        active -= 1;
      };
      await Promise.all(Array.from({ length: 6 }, () => limit(task)));
      expect(peak).toBe(2);
    });

    it("runs waiting tasks in order and frees the slot when a task fails", async () => {
      const limit = createLimiter(1);
      const order: number[] = [];
      const first = limit(async () => {
        order.push(1);
        throw new Error("boom");
      });
      const second = limit(async () => {
        order.push(2);
        return "ok";
      });
      await expect(first).rejects.toThrow("boom");
      await expect(second).resolves.toBe("ok");
      expect(order).toEqual([1, 2]);
      await expect(limit(async () => "again")).resolves.toBe("again");
    });
  });
});
