import { createReadStream, createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import "server-only";

import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetBucketCorsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

/**
 * Thin S3 client for RustFS (S3-compatible). All object storage goes through
 * this module; the rest of the app never builds URLs or credentials itself.
 *
 * Objects are private: the bucket has no public access and the app only ever
 * hands out short-lived presigned URLs after a permission check.
 */
function clientFor(endpoint: string): S3Client {
  return new S3Client({
    endpoint,
    credentials: {
      accessKeyId: env.RUSTFS_ACCESS_KEY,
      secretAccessKey: env.RUSTFS_SECRET_KEY,
    },
    forcePathStyle: true,
    region: "us-east-1",
  });
}

export const s3 = clientFor(env.RUSTFS_ENDPOINT);

/**
 * Used only to presign. A signature covers the host and path the browser will
 * request, so the URL handed to the browser must be built from the endpoint the
 * browser can actually reach — `RUSTFS_ENDPOINT` is a Compose-internal address
 * (`http://rustfs:9000`) that no browser can resolve. In production this is the
 * `files.` subdomain, proxied with the path intact.
 */
const publicS3 = env.RUSTFS_PUBLIC_ENDPOINT === env.RUSTFS_ENDPOINT ? s3 : clientFor(env.RUSTFS_PUBLIC_ENDPOINT);

/**
 * Browser uploads are cross-origin once files live on their own host, so the bucket
 * needs a CORS rule for the app's origin. Applied best-effort: an S3-compatible
 * store that refuses the call must not stop the app from starting.
 */
const BUCKET_CORS = {
  CORSRules: [
    {
      AllowedHeaders: ["*"],
      AllowedMethods: ["GET", "PUT", "HEAD"],
      AllowedOrigins: [env.APP_URL],
      ExposeHeaders: ["ETag", "Content-Length"],
      MaxAgeSeconds: 3600,
    },
  ],
};

async function ensureBucketCors(): Promise<void> {
  // Reading first: "no configuration yet" is the normal case for a new bucket, not
  // a failure, and it must not skip the write.
  let outdated = true;
  try {
    const existing = await s3.send(new GetBucketCorsCommand({ Bucket: BUCKET }));
    outdated =
      existing.CORSRules?.length !== BUCKET_CORS.CORSRules.length ||
      existing.CORSRules?.[0]?.AllowedOrigins?.join(",") !== BUCKET_CORS.CORSRules[0]?.AllowedOrigins?.join(",");
  } catch {
    outdated = true;
  }
  if (!outdated) return;
  try {
    await s3.send(new PutBucketCorsCommand({ Bucket: BUCKET, CORSConfiguration: BUCKET_CORS }));
  } catch (error) {
    logger.warn({ err: error }, "Could not configure bucket CORS; browser uploads may be blocked cross-origin");
  }
}

export const BUCKET = env.RUSTFS_BUCKET;

/** Idempotent bucket creation; called by scripts and the worker at startup. */
export async function ensureBucket(): Promise<void> {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: BUCKET }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: BUCKET }));
  }
  await ensureBucketCors();
}

export type HeadResult = {
  contentLength: number;
  contentType: string | null;
};

export async function headObject(key: string): Promise<HeadResult | null> {
  try {
    const head = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
    return { contentLength: head.ContentLength ?? 0, contentType: head.ContentType ?? null };
  } catch (error) {
    if (typeof error === "object" && error !== null && "name" in error && error.name === "NotFound") return null;
    throw error;
  }
}

/** First bytes of an object, used for MIME sniffing on confirm. */
export async function fetchPrefix(key: string, maxBytes = 4096): Promise<Buffer> {
  const result = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key, Range: `bytes=0-${maxBytes - 1}` }));
  const bytes = await result.Body?.transformToByteArray();
  return bytes ? Buffer.from(bytes) : Buffer.alloc(0);
}

/** Streaming object body (virus scanning large files without buffering). */
export async function fetchObjectStream(key: string): Promise<Readable> {
  const result = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
  const body = result.Body as unknown as { transformToNodeStream?: () => Readable } | undefined;
  if (typeof body?.transformToNodeStream === "function") return body.transformToNodeStream();
  const bytes = await result.Body?.transformToByteArray();
  return Readable.from([Buffer.from(bytes ?? new Uint8Array(0))]);
}

/** Full object bytes (thumbnail generation on confirm). */
export async function fetchObject(key: string): Promise<Buffer> {
  const result = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
  const bytes = await result.Body?.transformToByteArray();
  return bytes ? Buffer.from(bytes) : Buffer.alloc(0);
}

/** Streams an object to a file on disk; the object is never held in memory (video processing). */
export async function downloadObjectToFile(key: string, path: string): Promise<void> {
  const result = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
  const body = result.Body;
  if (!(body instanceof Readable)) throw new Error("Object body is not a stream");
  await pipeline(body, createWriteStream(path));
}

/** Uploads a file from disk as a stream, with its size signed as the content length (no buffering, no multipart). */
export async function uploadObjectFromFile(key: string, path: string, contentType: string): Promise<void> {
  const { size } = await stat(path);
  await s3.send(
    new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: createReadStream(path), ContentType: contentType, ContentLength: size }),
  );
}

export async function deleteObject(key: string): Promise<void> {
  await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
}

/** Server-side upload, used by the importer for bytes it fetched itself. */
export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body, ContentType: contentType, ContentLength: body.length }));
}

/**
 * Presigned PUT for the browser. `contentLength` and `contentType` are signed
 * as conditions, so a browser cannot upload a different size or type than the
 * one the server approved.
 */
export async function presignPut(key: string, contentType: string, contentLength: number, expiresInSeconds = 600): Promise<string> {
  return getSignedUrl(
    publicS3,
    new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: contentType, ContentLength: contentLength }),
    {
      expiresIn: expiresInSeconds,
    },
  );
}

export async function presignGet(
  key: string,
  options: { filename: string; inline?: boolean; expiresInSeconds?: number } = { filename: "file" },
): Promise<string> {
  const { filename, inline = false, expiresInSeconds = 300 } = options;
  const quoted = filename.replace(/"/g, "");
  return getSignedUrl(
    publicS3,
    new GetObjectCommand({
      Bucket: BUCKET,
      Key: key,
      ResponseContentDisposition: inline ? `inline; filename="${quoted}"` : `attachment; filename="${quoted}"`,
    }),
    { expiresIn: expiresInSeconds },
  );
}
