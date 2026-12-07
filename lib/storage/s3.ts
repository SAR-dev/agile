import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@/lib/env";

/**
 * Thin S3 client for RustFS (S3-compatible). All object storage goes through
 * this module; the rest of the app never builds URLs or credentials itself.
 *
 * Objects are private: the bucket has no public access and the app only ever
 * hands out short-lived presigned URLs after a permission check.
 */
export const s3 = new S3Client({
  endpoint: env.RUSTFS_ENDPOINT,
  credentials: {
    accessKeyId: env.RUSTFS_ACCESS_KEY,
    secretAccessKey: env.RUSTFS_SECRET_KEY,
  },
  forcePathStyle: true,
  region: "us-east-1",
});

export const BUCKET = env.RUSTFS_BUCKET;

/** Idempotent bucket creation; called by scripts and the worker at startup. */
export async function ensureBucket(): Promise<void> {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: BUCKET }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: BUCKET }));
  }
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

export async function deleteObject(key: string): Promise<void> {
  await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
}

/**
 * Presigned PUT for the browser. `contentLength` and `contentType` are signed
 * as conditions, so a browser cannot upload a different size or type than the
 * one the server approved.
 */
export async function presignPut(key: string, contentType: string, contentLength: number, expiresInSeconds = 600): Promise<string> {
  return getSignedUrl(s3, new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: contentType, ContentLength: contentLength }), {
    expiresIn: expiresInSeconds,
  });
}

export async function presignGet(
  key: string,
  options: { filename: string; inline?: boolean; expiresInSeconds?: number } = { filename: "file" },
): Promise<string> {
  const { filename, inline = false, expiresInSeconds = 300 } = options;
  const quoted = filename.replace(/"/g, "");
  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: BUCKET,
      Key: key,
      ResponseContentDisposition: inline ? `inline; filename="${quoted}"` : `attachment; filename="${quoted}"`,
    }),
    { expiresIn: expiresInSeconds },
  );
}
