import "server-only";

import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { downloadObjectToFile, uploadObjectFromFile } from "@/lib/storage/s3";
import type { ContextVideoPolicy } from "./policy";
import { type KeepReason, processVideoFile, skipReason, videoInputExtension } from "./process";

/**
 * Compress a video that is already in object storage. The object is streamed to a
 * temp file, encoded there, and the result is streamed back to `targetKey`, so
 * neither the source nor the output is ever held in memory. The temp directory
 * needs room for both files at once, and is removed on every path.
 *
 * Nothing in storage changes when the original is kept. Replacing or deleting
 * the old object is the caller's job, once its row points at the new one.
 */
export type StoredVideoOutcome =
  | { kind: "processed"; storageKey: string; sizeBytes: number; mimeType: "video/mp4"; extension: "mp4" }
  | { kind: "kept_original"; reason: KeepReason };

export async function compressStoredVideo(args: {
  sourceKey: string;
  targetKey: string;
  mimeType: string;
  /** Size as stored, used to skip small files without downloading them. */
  sizeBytes: number;
  policy: ContextVideoPolicy;
  /** The context's upload limit for video; a result above it is never stored. */
  maxBytes: number;
}): Promise<StoredVideoOutcome> {
  const skip = skipReason(args.policy, args.mimeType, args.sizeBytes);
  if (skip) return { kind: "kept_original", reason: skip };

  const dir = await mkdtemp(join(tmpdir(), "agile-video-"));
  try {
    const input = join(dir, `in.${videoInputExtension(args.mimeType)}`);
    await downloadObjectToFile(args.sourceKey, input);
    const outcome = await processVideoFile(
      { path: input, sizeBytes: (await stat(input)).size, mimeType: args.mimeType },
      join(dir, "out.mp4"),
      args.policy,
      { maxBytes: args.maxBytes },
    );
    if (outcome.kind !== "processed") return outcome;
    await uploadObjectFromFile(args.targetKey, outcome.path, outcome.mimeType);
    return {
      kind: "processed",
      storageKey: args.targetKey,
      sizeBytes: outcome.sizeBytes,
      mimeType: outcome.mimeType,
      extension: outcome.extension,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
