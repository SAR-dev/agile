import "server-only";

import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { promisify } from "node:util";
import ffmpegPath from "ffmpeg-static";
import type { ContextVideoPolicy } from "./policy";

/**
 * Server-side video re-encode for one upload context's effective policy.
 * File-in/file-out (no storage, no DB): the caller owns the temp files, and the
 * video itself is never read into memory. Testable on its own.
 *
 * Resize and compression happen in one ffmpeg pass (H.264/AAC MP4). The result
 * says either "processed" or "kept_original" with the reason. The original is
 * kept for: policy off, unsupported input, below the size threshold, a file
 * without a video track (for example an audio-only recording sniffed as WebM),
 * an empty result, or a result that is not smaller when `keepIfSmaller` is set
 * and the original already fits the policy's maximum dimensions. The caller
 * replaces the stored original; nothing keeps the uncompressed copy.
 *
 * Both limits hold after processing. The maximum width/height wins over
 * `keepIfSmaller`: an original larger than the maximum is never kept just
 * because the re-encode is bigger in bytes. The processed file is never larger
 * than `maxBytes` (the upload limit for the context), so an original that fits
 * the byte limit is kept instead of a result that does not.
 *
 * The output keeps the first video and first audio track only and carries no
 * container metadata, so camera data such as GPS position and device name does
 * not survive the re-encode.
 */

/** An encoded MP4 on disk; the caller moves or uploads it and removes it. */
export type ProcessedVideo = { path: string; sizeBytes: number; mimeType: "video/mp4"; extension: "mp4" };

/** The file to encode. `sizeBytes` is its size on disk, used for the threshold and "smaller" checks. */
export type VideoInput = { path: string; sizeBytes: number; mimeType: string };

/** Why the original was kept. `dimension_limit_unmet` means the maximum size could not be enforced (see `processVideo`). */
export type KeepReason =
  | "disabled"
  | "not_video"
  | "below_threshold"
  | "no_video_track"
  | "empty_result"
  | "not_smaller"
  | "exceeds_byte_limit"
  | "dimension_limit_unmet";

export type VideoOutcome = ({ kind: "processed" } & ProcessedVideo) | { kind: "kept_original"; reason: KeepReason };

export type VideoSize = { width: number; height: number };

/** Hard cap on one encode, so a pathological file cannot hold a worker slot forever. */
const ENCODE_TIMEOUT_MS = 10 * 60 * 1000;

/** At most half the cores (1 to 4) encode at once; further uploads wait instead of starving the app server. */
export const MAX_CONCURRENT_ENCODES = Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2)));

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

/** File extension for a downloaded input, so ffmpeg and a person looking in the temp dir can tell what it is. */
export function videoInputExtension(mimeType: string): string {
  return INPUT_EXTENSION[mimeType] ?? "video";
}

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

/**
 * Displayed size of the first video stream, read from the stream list ffmpeg
 * prints on stderr (the repo ships ffmpeg only, no ffprobe). Quarter-turn
 * rotation (display matrix or the legacy `rotate` tag) swaps the axes, because
 * ffmpeg auto-rotates on output and the policy limits apply to what is shown.
 * Null when no video stream or size can be found.
 */
export function parseVideoSize(stderr: string): VideoSize | null {
  const stream = /Video:.*?, (\d{2,5})x(\d{2,5})[ ,[]/.exec(stderr);
  if (!stream) return null;
  const width = Number(stream[1]);
  const height = Number(stream[2]);
  const rest = stderr.slice(stream.index);
  const rotation = /rotation of (-?\d+(?:\.\d+)?) degrees/.exec(rest) ?? /\brotate\s*:\s*(-?\d+)/.exec(rest);
  const turns = rotation ? Math.round(Math.abs(Number(rotation[1])) / 90) : 0;
  return turns % 2 === 1 ? { width: height, height: width } : { width, height };
}

/**
 * Whether an original already fits the policy's maximum width/height. With no
 * maximum set it always fits; when a maximum is set but the size is unknown it
 * counts as not fitting, so the limit is enforced rather than skipped.
 */
export function fitsDimensionLimits(size: VideoSize | null, policy: Pick<ContextVideoPolicy, "maxWidth" | "maxHeight">): boolean {
  const maxWidth = policy.maxWidth && policy.maxWidth > 0 ? policy.maxWidth : null;
  const maxHeight = policy.maxHeight && policy.maxHeight > 0 ? policy.maxHeight : null;
  if (!maxWidth && !maxHeight) return true;
  if (!size) return false;
  return (!maxWidth || size.width <= maxWidth) && (!maxHeight || size.height <= maxHeight);
}

/** ffmpeg exits non-zero when given an input and no output, after printing the stream list; that is the probe. */
async function probeVideoSize(binary: string, input: string): Promise<VideoSize | null> {
  try {
    await execFileAsync(binary, ["-nostdin", "-hide_banner", "-i", input], {
      timeout: 30_000,
      killSignal: "SIGKILL",
      maxBuffer: 1024 * 1024,
    });
    return null;
  } catch (error) {
    const stderr = typeof error === "object" && error !== null && "stderr" in error ? String(error.stderr) : "";
    return parseVideoSize(stderr);
  }
}

/**
 * Why a file needs no encode at all, decided from the policy, type and size alone,
 * so a caller can skip downloading it. Null means it should be processed.
 */
export function skipReason(
  policy: Pick<ContextVideoPolicy, "runAt" | "minSizeBytes">,
  mimeType: string,
  sizeBytes: number,
): KeepReason | null {
  if (policy.runAt !== "server") return "disabled";
  if (!mimeType.startsWith("video/")) return "not_video";
  if (sizeBytes === 0 || sizeBytes < policy.minSizeBytes) return "below_threshold";
  return null;
}

/**
 * Encode `input` to `outputPath` (an `.mp4` path the caller chose) when the policy calls for it.
 *
 * @param options.maxBytes the upload limit for the video kind in this context; when set, a result larger than it is never returned.
 */
export async function processVideoFile(
  input: VideoInput,
  outputPath: string,
  policy: ContextVideoPolicy,
  options: { maxBytes?: number } = {},
): Promise<VideoOutcome> {
  const skip = skipReason(policy, input.mimeType, input.sizeBytes);
  if (skip) return { kind: "kept_original", reason: skip };
  if (!ffmpegPath) throw new Error("ffmpeg binary is missing");
  const binary = ffmpegPath;

  return limitEncodes(async (): Promise<VideoOutcome> => {
    try {
      await execFileAsync(binary, videoArgs(input.path, outputPath, policy), {
        timeout: ENCODE_TIMEOUT_MS,
        killSignal: "SIGKILL",
        // Only errors are logged (-loglevel error); the cap just keeps a noisy failure from growing without bound.
        maxBuffer: 16 * 1024 * 1024,
      });
    } catch (error) {
      if (hasNoVideoTrack(error)) return { kind: "kept_original", reason: "no_video_track" };
      throw error;
    }
    const sizeBytes = await outputSize(outputPath);
    if (sizeBytes === 0) return { kind: "kept_original", reason: "empty_result" };

    const result: VideoOutcome = { kind: "processed", path: outputPath, sizeBytes, mimeType: "video/mp4", extension: "mp4" };
    const overByteLimit = options.maxBytes !== undefined && sizeBytes > options.maxBytes;
    const notSmaller = sizeBytes >= input.sizeBytes;
    if (!overByteLimit && !(policy.keepIfSmaller && notSmaller)) return result;

    // The original can only stand in if it already respects the maximum dimensions.
    if (fitsDimensionLimits(await probeVideoSize(binary, input.path), policy)) {
      return { kind: "kept_original", reason: overByteLimit ? "exceeds_byte_limit" : "not_smaller" };
    }
    // Over the maximum size: the resized result wins, unless it breaks the byte limit too.
    // Both limits cannot be met then, and the byte limit wins; the caller should surface it.
    return overByteLimit ? { kind: "kept_original", reason: "dimension_limit_unmet" } : result;
  });
}

/** Size of the encoder's output, 0 when it wrote nothing. */
async function outputSize(path: string): Promise<number> {
  try {
    return (await stat(path)).size;
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return 0;
    throw error;
  }
}
