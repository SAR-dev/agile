import "server-only";

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import ffmpegPath from "ffmpeg-static";
import type { ContextVideoPolicy } from "./policy";

/**
 * Server-side video re-encode for one upload context's effective policy.
 * Pure bytes-in/bytes-out (no storage, no DB) so it is testable on its own.
 *
 * Resize and compression happen in one ffmpeg pass (H.264/AAC MP4). Returns
 * null for "keep the original": policy off, unsupported input, below the size
 * threshold, a file without a video track (for example an audio-only
 * recording sniffed as WebM), an empty result, or a result that is not smaller
 * when `keepIfSmaller` is set. The caller replaces the stored original;
 * nothing keeps the uncompressed copy.
 *
 * The output keeps the first video and first audio track only and carries no
 * container metadata, so camera data such as GPS position and device name does
 * not survive the re-encode.
 */

export type ProcessedVideo = { bytes: Buffer; mimeType: "video/mp4"; extension: "mp4" };

/** Hard cap on one encode, so a pathological file cannot hold the request forever. */
const ENCODE_TIMEOUT_MS = 10 * 60 * 1000;

/** At most half the cores (1 to 4) encode at once; further uploads wait instead of starving the app server. */
const MAX_CONCURRENT_ENCODES = Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2)));

const INPUT_EXTENSION: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/ogg": "ogv",
  "video/quicktime": "mov",
  "video/x-msvideo": "avi",
  "video/x-matroska": "mkv",
  "video/x-ms-wmv": "wmv",
  "video/mpeg": "mpg",
};

const execFileAsync = promisify(execFile);

/** Runs tasks with at most `max` in flight, in arrival order. Exported for tests. */
export function createLimiter(max: number): <T>(task: () => Promise<T>) => Promise<T> {
  let active = 0;
  const waiting: Array<() => void> = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= max) {
      // The finishing task hands its slot straight to the next waiter, so `active` stays unchanged.
      await new Promise<void>((resolve) => waiting.push(resolve));
    } else {
      active += 1;
    }
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  };
}

const limitEncodes = createLimiter(MAX_CONCURRENT_ENCODES);

/**
 * Caps each axis at the configured maximum (never upscales), keeps the aspect
 * ratio and always produces even sizes. libx264 with yuv420p rejects odd
 * widths and heights, so the filter also runs when no maximum is set, and a
 * width or height taken from the source or from an odd limit is rounded down.
 */
export function scaleFilter(policy: Pick<ContextVideoPolicy, "maxWidth" | "maxHeight">): string {
  const width = policy.maxWidth && policy.maxWidth > 0 ? policy.maxWidth : null;
  const height = policy.maxHeight && policy.maxHeight > 0 ? policy.maxHeight : null;
  if (width && height) {
    return `scale=w='min(${width},iw)':h='min(${height},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;
  }
  if (width) return `scale=w='trunc(min(${width},iw)/2)*2':h=-2`;
  if (height) return `scale=w=-2:h='trunc(min(${height},ih)/2)*2'`;
  return "scale=w='trunc(iw/2)*2':h='trunc(ih/2)*2'";
}

/** The ffmpeg argument list for one input file, exported so tests can assert the flags. */
export function videoArgs(input: string, output: string, policy: ContextVideoPolicy): string[] {
  const args = [
    "-nostdin",
    "-y",
    "-loglevel",
    "error",
    "-i",
    input,
    // First video track (required) and first audio track (optional) only.
    "-map",
    "0:v:0",
    "-map",
    "0:a:0?",
    // Drop container metadata and chapters (GPS, device and title tags).
    "-map_metadata",
    "-1",
    "-map_chapters",
    "-1",
    "-c:v",
    "libx264",
    "-preset",
    policy.preset,
    "-crf",
    String(policy.crf),
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-vf",
    scaleFilter(policy),
  ];
  if (policy.audioBitrateKbps > 0) args.push("-c:a", "aac", "-b:a", `${policy.audioBitrateKbps}k`);
  else args.push("-an");
  args.push(output);
  return args;
}

/** ffmpeg refuses `-map 0:v:0` when the file has no video track, which means "nothing to compress". */
function hasNoVideoTrack(error: unknown): boolean {
  const stderr = typeof error === "object" && error !== null && "stderr" in error ? String(error.stderr) : "";
  return /matches no streams/i.test(stderr);
}

export async function processVideo(bytes: Buffer, mimeType: string, policy: ContextVideoPolicy): Promise<ProcessedVideo | null> {
  if (policy.runAt !== "server") return null;
  if (!mimeType.startsWith("video/")) return null;
  if (bytes.length === 0 || bytes.length < policy.minSizeBytes) return null;
  if (!ffmpegPath) throw new Error("ffmpeg binary is missing");
  const binary = ffmpegPath;

  return limitEncodes(async () => {
    const dir = await mkdtemp(join(tmpdir(), "agile-video-"));
    try {
      const input = join(dir, `in.${INPUT_EXTENSION[mimeType] ?? "video"}`);
      const output = join(dir, "out.mp4");
      await writeFile(input, bytes);
      try {
        await execFileAsync(binary, videoArgs(input, output, policy), {
          timeout: ENCODE_TIMEOUT_MS,
          killSignal: "SIGKILL",
          // Only errors are logged (-loglevel error); the cap just keeps a noisy failure from growing without bound.
          maxBuffer: 16 * 1024 * 1024,
        });
      } catch (error) {
        if (hasNoVideoTrack(error)) return null;
        throw error;
      }
      const processed = await readFile(output);
      if (processed.length === 0) return null;
      if (policy.keepIfSmaller && processed.length >= bytes.length) return null;
      return { bytes: processed, mimeType: "video/mp4" as const, extension: "mp4" as const };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}
