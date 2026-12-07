#!/usr/bin/env node

require("dotenv").config();

const nodemailer = require("nodemailer");
const pino = require("pino");
const PgBoss = require("pg-boss");
const { Pool } = require("pg");
const { CreateBucketCommand, DeleteObjectCommand, HeadBucketCommand, S3Client } = require("@aws-sdk/client-s3");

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

async function ensureBucket() {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: BUCKET }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: BUCKET }));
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
  await ensureBucket();
  await boss.work("email.send", handleEmail);
  await boss.work("cleanup.expired", handleCleanup);
  await boss.work("cleanup.attachments", handleOrphanAttachments);
  await boss.schedule("cleanup.expired", "17 3 * * *", {}, { tz: "UTC" });
  await boss.schedule("cleanup.attachments", "7 * * * *", {}, { tz: "UTC" });
  logger.info("worker ready");
}

main().catch((error) => {
  logger.error({ err: error }, "worker startup failed");
  process.exitCode = 1;
});
