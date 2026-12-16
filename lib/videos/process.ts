import "server-only";

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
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
 * threshold, an empty result, or a result that is not smaller when
 * `keepIfSmaller` is set. The caller replaces the stored original; nothing
 * keeps the uncompressed copy.
 */

export type ProcessedVideo = { bytes: Buffer; mimeType: "video/mp4"; extension: "mp4" };

/** Hard cap on one encode, so a pathological file cannot hold the request forever. */
const ENCODE_TIMEOUT_MS = 10 * 60 * 1000;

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

/** Caps each axis at the configured maximum (never upscales) and keeps the aspect ratio, rounded to even sizes for H.264. */
export function scaleFilter(policy: Pick<ContextVideoPolicy, "maxWidth" | "maxHeight">): string | null {
  const width = policy.maxWidth && policy.maxWidth > 0 ? policy.maxWidth : null;
  const height = policy.maxHeight && policy.maxHeight > 0 ? policy.maxHeight : null;
  if (!width && !height) return null;
  if (width && height) {
    return `scale=w='min(${width},iw)':h='min(${height},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;
  }
  if (width) return `scale=w='min(${width},iw)':h=-2`;
  return `scale=w=-2:h='min(${height},ih)'`;
}

/** The ffmpeg argument list for one input file, exported so tests can assert the flags. */
export function videoArgs(input: string, output: string, policy: ContextVideoPolicy): string[] {
  const args = [
    "-y",
    "-loglevel",
    "error",
    "-i",
    input,
    "-map",
    "0:v:0",
    "-map",
    "0:a?",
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
  ];
  const scale = scaleFilter(policy);
  if (scale) args.push("-vf", scale);
  if (policy.audioBitrateKbps > 0) args.push("-c:a", "aac", "-b:a", `${policy.audioBitrateKbps}k`);
  else args.push("-an");
  args.push(output);
  return args;
}

export async function processVideo(bytes: Buffer, mimeType: string, policy: ContextVideoPolicy): Promise<ProcessedVideo | null> {
  if (policy.runAt !== "server") return null;
  if (!mimeType.startsWith("video/")) return null;
  if (bytes.length === 0 || bytes.length < policy.minSizeBytes) return null;
  if (!ffmpegPath) throw new Error("ffmpeg binary is missing");

  const dir = await mkdtemp(join(tmpdir(), "agile-video-"));
  try {
    const input = join(dir, `in.${INPUT_EXTENSION[mimeType] ?? "video"}`);
    const output = join(dir, "out.mp4");
    await writeFile(input, bytes);
    await execFileAsync(ffmpegPath, videoArgs(input, output, policy), {
      timeout: ENCODE_TIMEOUT_MS,
      killSignal: "SIGKILL",
      // ffmpeg writes its progress to stderr; the default 1 MB cap is too small for long files.
      maxBuffer: 16 * 1024 * 1024,
    });
    const processed = await readFile(output);
    if (processed.length === 0) return null;
    if (policy.keepIfSmaller && processed.length >= bytes.length) return null;
    return { bytes: processed, mimeType: "video/mp4", extension: "mp4" };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
