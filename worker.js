#!/usr/bin/env node

require("dotenv").config();

const nodemailer = require("nodemailer");
const pino = require("pino");
const PgBoss = require("pg-boss");
const { Pool } = require("pg");
const {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetBucketCorsCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  S3Client,
} = require("@aws-sdk/client-s3");

/**
 * RustFS (S3) access for the attachment jobs. The worker only ever touches
 * orphaned objects; live downloads go through presigned URLs in the app.
 */
const s3 = new S3Client({
  endpoint: process.env.RUSTFS_ENDPOINT || "http://localhost:9000",
  credentials: {
    accessKeyId: process.env.RUSTFS_ACCESS_KEY || "dev",
    secretAccessKey: process.env.RUSTFS_SECRET_KEY || "dev-secret-change-me",
  },
  forcePathStyle: true,
  region: "us-east-1",
});
const BUCKET = process.env.RUSTFS_BUCKET || "attachments";

const APP_URL = (process.env.APP_URL || "http://localhost:4000").replace(/\/$/, "");

/** Browser uploads are cross-origin once files live on files.<DOMAIN>. */
async function ensureBucket() {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: BUCKET }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: BUCKET }));
  }
  try {
    const cors = {
      CORSRules: [
        {
          AllowedHeaders: ["*"],
          AllowedMethods: ["GET", "PUT", "HEAD"],
          AllowedOrigins: [APP_URL],
          ExposeHeaders: ["ETag", "Content-Length"],
          MaxAgeSeconds: 3600,
        },
      ],
    };
    let outdated = true;
    try {
      const existing = await s3.send(new GetBucketCorsCommand({ Bucket: BUCKET }));
      outdated = existing.CORSRules?.length !== 1 || existing.CORSRules?.[0]?.AllowedOrigins?.join(",") !== APP_URL;
    } catch {
      outdated = true;
    }
    if (outdated) await s3.send(new PutBucketCorsCommand({ Bucket: BUCKET, CORSConfiguration: cors }));
  } catch (error) {
    logger.warn({ err: error }, "could not configure attachment bucket CORS; browser uploads may be blocked");
  }
}

const logger = pino({
  level: process.env.NODE_ENV === "test" ? "silent" : "info",
  redact: { paths: ["email", "to", "token", "code", "password", "secret"], remove: true },
});

const databaseUrl = process.env.DATABASE_URL || "postgres://postgres:dev@localhost:55432/app";
const from = process.env.SMTP_FROM || "Agile <no-reply@example.test>";
const smtpPort = Number(process.env.SMTP_PORT || 11025);
const pool = new Pool({ connectionString: databaseUrl, max: 5 });

const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "localhost",
  port: smtpPort,
  secure: smtpPort === 465,
  auth: process.env.SMTP_USER && process.env.SMTP_PASS ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
});

const boss = new PgBoss(databaseUrl);

/**
 * Notification emails are enqueued as `email.send` jobs by
 * `lib/notifications/bus.ts`: the bus renders the message and includes the
 * notification id, and `handleEmail` below delivers it with the shared SMTP
 * transport. The TypeScript catch-up helper `queueNotificationEmails()` lives
 * in `lib/notifications/bus.ts`; it is called from the app/CLI rather than here
 * because the standalone image copies only the compiled app plus this plain
 * CommonJS entrypoint (no TypeScript sources for the worker to import).
 */
async function handleEmail(jobs) {
  for (const job of jobs) {
    const data = job.data;
    if (typeof data !== "object" || data === null) {
      throw new Error("email.send: job data must be an object");
    }
    const { to, subject, text, html } = data;
    if ([to, subject, text, html].some((value) => typeof value !== "string")) {
      throw new Error("email.send: to, subject, text and html must all be strings");
    }
    await transport.sendMail({ from, to, subject, text, html });
    // Mark single-notification emails as delivered so the catch-up pass cannot
    // send them twice. Digest jobs batch many rows and have no notificationId.
    if (typeof data.notificationId === "string" && /^[0-9a-f-]{36}$/i.test(data.notificationId)) {
      try {
        await pool.query("UPDATE notifications SET emailed_at = now(), email_pending = false WHERE id = $1 AND emailed_at IS NULL", [
          data.notificationId,
        ]);
      } catch (error) {
        logger.warn({ err: error, jobId: job.id }, "could not mark notification email as delivered");
      }
    }
    logger.info({ email: to, jobId: job.id, template: "queued" }, "email sent");
  }
}

async function handleCleanup() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const codes = await client.query("DELETE FROM login_codes WHERE expires_at < now() - interval '7 days'");
    const sessions = await client.query("DELETE FROM sessions WHERE expires_at < now() - interval '7 days'");
    const limits = await client.query("DELETE FROM rate_limits WHERE window_start < now() - interval '2 hours'");
    await client.query("COMMIT");
    logger.info({ codes: codes.rowCount, sessions: sessions.rowCount, limits: limits.rowCount }, "expired rows removed");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Remove orphaned attachment objects: uploads that stayed `pending` (the
 * browser never finished the PUT/confirm) and soft-deleted rows whose object
 * delete failed earlier. Hard-deletes the rows once the object is gone.
 */
async function handleOrphanAttachments() {
  const client = await pool.connect();
  try {
    const pending = await client.query(
      "SELECT id, storage_key FROM attachments WHERE status = 'pending' AND deleted_at IS NULL AND created_at < now() - interval '1 hour'",
    );
    const deleted = await client.query(
      "SELECT id, storage_key FROM attachments WHERE deleted_at IS NOT NULL AND deleted_at < now() - interval '1 day'",
    );
    let objects = 0;
    let rows = 0;
    for (const row of [...pending.rows, ...deleted.rows]) {
      try {
        await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: row.storage_key }));
        await client.query("DELETE FROM attachments WHERE id = $1", [row.id]);
        objects += 1;
        rows += 1;
      } catch (error) {
        logger.warn({ err: error, attachmentId: row.id }, "orphan attachment cleanup failed for one row");
      }
    }
    logger.info({ objects, rows }, "orphan attachments cleaned");
  } finally {
    client.release();
  }
}

/**
 * Trigger the TypeScript digest service through its authenticated internal
 * route: the standalone image copies only this CommonJS entrypoint, not the
 * compiled lib/ or emails/ modules. The service claims rows idempotently, so
 * a retry cannot send the same digest twice.
 */
async function handleDigest(jobs) {
  const appUrl = (process.env.APP_URL || "http://localhost:4000").replace(/\/$/, "");
  const secret = process.env.AUTH_SECRET || "dev-only-auth-secret-change-me";
  for (const job of jobs) {
    const response = await fetch(`${appUrl}/api/jobs/digest`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
      body: JSON.stringify(job.data && typeof job.data === "object" ? job.data : {}),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`notification.digest: ${response.status} ${detail}`);
    }
    logger.info({ jobId: job.id, result: await response.json().catch(() => null) }, "daily digest sent");
  }
}

let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, "worker shutting down");
  try {
    await boss.stop({ graceful: true, wait: true, timeout: 30000 });
  } catch (error) {
    logger.error({ err: error }, "worker stop failed");
  }
  try {
    await pool.end();
  } catch (error) {
    logger.error({ err: error }, "database pool close failed");
  }
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

async function main() {
  boss.on("error", (error) => logger.error({ err: error }, "queue error"));
  await boss.start();
  // schedule() requires the queues to exist; create them explicitly so the
  // worker can start on a fresh database (send-only queues would otherwise
  // only appear after the app's first email). Idempotent if they exist.
  await boss.createQueue("email.send");
  await boss.createQueue("cleanup.expired");
  await boss.createQueue("cleanup.attachments");
  await boss.createQueue("notification.digest");
  await ensureBucket();
  await boss.work("email.send", handleEmail);
  await boss.work("cleanup.expired", handleCleanup);
  await boss.work("cleanup.attachments", handleOrphanAttachments);
  await boss.work("notification.digest", handleDigest);
  await boss.schedule("cleanup.expired", "17 3 * * *", {}, { tz: "UTC" });
  await boss.schedule("cleanup.attachments", "7 * * * *", {}, { tz: "UTC" });
  await boss.schedule("notification.digest", "0 * * * *", {}, { tz: "UTC" });
  logger.info("worker ready");
}

module.exports = { handleEmail, handleDigest, handleCleanup, handleOrphanAttachments };

if (require.main === module) {
  main().catch((error) => {
    logger.error({ err: error }, "worker startup failed");
    process.exitCode = 1;
  });
}
