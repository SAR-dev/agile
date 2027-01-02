#!/usr/bin/env node

require("dotenv").config();

const crypto = require("node:crypto");
const fs = require("node:fs");
const dns = require("node:dns/promises");
const net = require("node:net");
const nodemailer = require("nodemailer");
const pino = require("pino");
const PgBoss = require("pg-boss");
const { Pool } = require("pg");
const { cleanupStatements } = require("./lib/jobs/cleanup-sql.mjs");
const { flushErrorReporting, initErrorReporting, reportLogCall } = require("./lib/jobs/error-reporting.mjs");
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
// Mirror lib/env.ts: RUSTFS_* wins, AWS_* fallbacks so AWS-vars-only
// deployments (R2/S3) reap orphans against the right endpoint.
const s3 = new S3Client({
  endpoint: process.env.RUSTFS_ENDPOINT || process.env.AWS_ENDPOINT_URL_S3 || "http://localhost:9000",
  credentials: {
    accessKeyId: process.env.RUSTFS_ACCESS_KEY || process.env.AWS_ACCESS_KEY_ID || "dev",
    secretAccessKey: process.env.RUSTFS_SECRET_KEY || process.env.AWS_SECRET_ACCESS_KEY || "dev-secret-change-me",
  },
  forcePathStyle: true,
  region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "us-east-1",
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
  hooks: {
    logMethod(args, method, level) {
      if (level >= 50) reportLogCall(args);
      method.apply(this, args);
    },
  },
});

/** Logs a job failure with the queue name and job ids, then rethrows so pg-boss still retries. */
function traced(name, handler) {
  return async (jobs) => {
    try {
      return await handler(jobs);
    } catch (error) {
      const list = Array.isArray(jobs) ? jobs : [jobs];
      logger.error({ err: error, job: name, jobIds: list.map((job) => job?.id) }, "job failed");
      throw error;
    }
  };
}

const databaseUrl = process.env.DATABASE_URL || "postgres://postgres:dev@localhost:55432/app";
const from = process.env.SMTP_FROM || "Agile <no-reply@example.test>";
const smtpPort = Number(process.env.SMTP_PORT || 11025);
const pool = new Pool({ connectionString: databaseUrl, max: 5 });

const LOCAL_SMTP_HOSTS = new Set(["localhost", "127.0.0.1", "mailpit", "host.docker.internal"]);
const smtpHost = process.env.SMTP_HOST || "localhost";

const transport = nodemailer.createTransport({
  host: smtpHost,
  port: smtpPort,
  secure: smtpPort === 465,
  requireTLS: smtpPort !== 465 && !LOCAL_SMTP_HOSTS.has(smtpHost.toLowerCase()),
  auth: process.env.SMTP_USER && process.env.SMTP_PASS ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
});

const boss = new PgBoss(databaseUrl);

/**
 * Shared secret derivation for the internal /api/jobs/* calls and webhook
 * decryption. Mirrors lib/env.ts + lib/jobs/authorize.ts and
 * lib/crypto/secret-box.ts: the standalone image copies only this plain
 * CommonJS entrypoint, so the rules are restated here (keep in sync; the
 * tests in tests/worker/security-sync.test.ts pin the behaviour).
 * Production refuses published development defaults instead of silently
 * falling back to them; development keeps the local defaults.
 */
const DEV_TOTP_ENC_KEY = "dev-only-totp-encryption-key-change-me-000000";
const DEV_JOB_SECRET = "dev-only-job-secret-change-me";

function isProduction() {
  return process.env.NODE_ENV === "production";
}

/** Bearer token for /api/jobs/*: JOB_SECRET, falling back to CRON_SECRET. */
function jobSecret() {
  const secret = process.env.JOB_SECRET || process.env.CRON_SECRET;
  if (secret) return secret;
  if (isProduction()) {
    throw new Error("JOB_SECRET (or CRON_SECRET) is not set; refusing to call /api/jobs/* without it (see docs/env.md)");
  }
  return DEV_JOB_SECRET;
}

/** Key material for webhook-secret decryption (same derivation as secret-box). */
function totpEncKey() {
  const key = process.env.TOTP_ENC_KEY;
  if (key && key !== DEV_TOTP_ENC_KEY) return key;
  if (isProduction()) {
    throw new Error(
      "TOTP_ENC_KEY is unset or still the development default; refusing to decrypt webhook secrets with it (see docs/env.md)",
    );
  }
  return key || DEV_TOTP_ENC_KEY;
}

/** Storage credentials must not be the published dev defaults in production. */
function assertStorageSecret() {
  const key = process.env.RUSTFS_SECRET_KEY;
  if (isProduction() && (!key || key === "dev-secret-change-me")) {
    throw new Error("RUSTFS_SECRET_KEY must be set to a real secret in production (see docs/env.md)");
  }
}

/** POSTs each job to an internal /api/jobs/* route in the app process. */
async function postJobRoute(route, label, doneMessage, jobs) {
  const secret = jobSecret();
  for (const job of jobs) {
    const response = await fetch(`${APP_URL}${route}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${secret}`, "x-request-id": job.id },
      body: JSON.stringify(job.data && typeof job.data === "object" ? job.data : {}),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`${label}: ${response.status} ${detail}`);
    }
    logger.info({ jobId: job.id, result: await response.json().catch(() => null) }, doneMessage);
  }
}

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
    // Same retention DELETEs as runCleanup() in lib/jobs/cleanup.ts.
    const counts = {};
    for (const statement of cleanupStatements()) {
      const result = await client.query(statement.sql, statement.params);
      counts[statement.label] = result.rowCount;
    }
    await client.query("COMMIT");
    logger.info(counts, "expired rows removed");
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
    await failStuckVideos(client);
    // Bounded per run, mirroring lib/jobs/cleanup.ts (500/500): the hourly
    // schedule retries whatever remains instead of one unbounded pass.
    const pending = await client.query(
      "SELECT id, storage_key FROM attachments WHERE status = 'pending' AND deleted_at IS NULL AND created_at < now() - interval '1 hour' LIMIT 500",
    );
    const deleted = await client.query(
      "SELECT id, storage_key FROM attachments WHERE deleted_at IS NOT NULL AND deleted_at < now() - interval '1 day' LIMIT 500",
    );
    let objects = 0;
    let rows = 0;
    for (const row of [...pending.rows, ...deleted.rows]) {
      try {
        await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: row.storage_key }));
        await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: `${row.storage_key}.thumb.webp` })).catch(() => {});
        await client.query("DELETE FROM attachments WHERE id = $1", [row.id]);
        objects += 1;
        rows += 1;
      } catch (error) {
        logger.warn({ err: error, attachmentId: row.id }, "orphan attachment cleanup failed for one row");
      }
    }
    logger.info({ objects, rows }, "orphan attachments cleaned");
    await removeStaleFeedbackPhotos(client);
    await removeStaleChatFiles(client);
  } finally {
    client.release();
  }
}

/** Mirrors sweepChatFiles in lib/ai/chat-files.ts; keep the two in sync. */
async function removeStaleChatFiles(client) {
  const stale = await client.query(
    "SELECT id, storage_key FROM ai_chat_files WHERE message_id IS NULL AND (created_at < now() - interval '1 day' OR (NOT ready AND created_at < now() - interval '1 hour')) LIMIT 500",
  );
  let removed = 0;
  for (const row of stale.rows) {
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: row.storage_key }));
      await client.query("DELETE FROM ai_chat_files WHERE id = $1", [row.id]);
      removed += 1;
    } catch (error) {
      logger.warn({ err: error, fileId: row.id }, "chat file cleanup failed for one row");
    }
  }
  logger.info({ removed }, "chat files cleaned");
}

/** Mirrors runFeedbackPhotoCleanup in lib/jobs/cleanup.ts; keep the two in sync. */
async function removeStaleFeedbackPhotos(client) {
  await client.query(
    "UPDATE feedback_photos SET deleted_at = now() WHERE status = 'ready' AND post_id IS NULL AND reply_id IS NULL AND deleted_at IS NULL AND created_at < now() - interval '1 day'",
  );
  const stale = await client.query(
    "SELECT id, storage_key FROM feedback_photos WHERE (status = 'pending' AND created_at < now() - interval '1 hour') OR deleted_at < now() - interval '1 day' LIMIT 500",
  );
  let removed = 0;
  for (const row of stale.rows) {
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: row.storage_key }));
      await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: `${row.storage_key}.thumb.webp` })).catch(() => {});
      await client.query("DELETE FROM feedback_photos WHERE id = $1", [row.id]);
      removed += 1;
    } catch (error) {
      logger.warn({ err: error, photoId: row.id }, "feedback photo cleanup failed for one row");
    }
  }
  logger.info({ removed }, "feedback photos cleaned");
}

/**
 * Trigger the TypeScript digest service through its authenticated internal
 * route: the standalone image copies only this CommonJS entrypoint, not the
 * compiled lib/ or emails/ modules. The service claims rows idempotently, so
 * a retry cannot send the same digest twice.
 */
async function handleDigest(jobs) {
  await postJobRoute("/api/jobs/digest", "notification.digest", "daily digest sent", jobs);
}

/**
 * Webhook delivery (roadmap Phase 8). Mirrors `lib/webhooks/deliver.ts`: the
 * standalone image copies only this entrypoint, so the attempt ledger,
 * HMAC signing and SSRF guard are reimplemented here against pg. Keep the
 * two in sync. Secrets use the same AES-256-GCM `iv.tag.ct` format as
 * lib/crypto/secret-box.ts.
 */
const WEBHOOK_MAX_ATTEMPTS = 5;

function decryptWebhookSecret(stored) {
  const key = crypto.createHash("sha256").update(totpEncKey()).digest();
  const [iv, tag, ciphertext] = stored.split(".");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

/** Mirrors classifyAddress in lib/ai/url-policy.ts — keep the two in sync. */
function classifyIp(address) {
  const version = net.isIP(address);
  if (version === 4) {
    const parts = address.split(".");
    if (parts.length !== 4) return "blocked";
    const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
    if (!octets.every((octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255)) return "blocked";
    const [a, b] = octets;
    if (a === 169 && b === 254) return "blocked"; // link-local, cloud metadata
    if (address === "100.100.100.200") return "blocked"; // Alibaba metadata
    if (a === 127) return "private";
    if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return "private";
    if (a === 100 && b >= 64 && b <= 127) return "private"; // carrier-grade NAT
    if (a === 0 || a >= 224) return "blocked";
    return "public";
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    if (lower === "::") return "blocked";
    if (lower === "::1") return "private";
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped?.[1]) return classifyIp(mapped[1]);
    if (lower === "fd00:ec2::254") return "blocked"; // AWS IMDSv6
    if (/^fe[89ab]/.test(lower)) return "blocked"; // fe80::/10 link-local
    if (/^f[cd]/.test(lower)) return "private"; // unique local
    if (lower.startsWith("ff")) return "blocked"; // multicast
    return "public";
  }
  return "blocked";
}

async function assertWebhookUrl(raw) {
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("webhook URL must be http or https");
  if (url.username || url.password) throw new Error("webhook URL must not contain credentials");
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const addresses = await dns.lookup(hostname, { all: true });
  if (addresses.length === 0) throw new Error("webhook URL does not resolve");
  const classes = addresses.map((entry) => classifyIp(entry.address));
  if (classes.includes("blocked")) throw new Error("webhook URL resolves to a blocked address");
  const hasPrivate = classes.includes("private");
  if (hasPrivate && classes.includes("public")) throw new Error("webhook URL resolves to mixed addresses");
  const allowPrivate = process.env.AI_ALLOW_PRIVATE_NETWORK === "1" || process.env.AI_ALLOW_PRIVATE_NETWORK === "true";
  if (hasPrivate && !allowPrivate) throw new Error("webhook URL resolves to a private address");
  if (url.protocol === "http:" && !hasPrivate) throw new Error("public webhook URLs must use https");
  const pinned = addresses[0];
  return { url, hostname, address: pinned.address, family: pinned.family };
}

/** Connects to the validated address without re-resolving (DNS-rebinding safe; mirrors lib/ai/client.ts). */
function postWebhookPinned(target, body, headers) {
  return new Promise((resolve, reject) => {
    const transport = target.url.protocol === "https:" ? require("node:https") : require("node:http");
    const request = transport.request(
      {
        hostname: target.hostname,
        port: target.url.port || undefined,
        path: `${target.url.pathname}${target.url.search}`,
        method: "POST",
        headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body), ...headers },
        lookup: (_hostname, options, callback) => {
          if (options.all) callback(null, [{ address: target.address, family: target.family }]);
          else callback(null, target.address, target.family);
        },
        timeout: 10_000,
      },
      (response) => {
        let size = 0;
        response.on("data", (chunk) => {
          size += chunk.length;
          if (size > 64 * 1024) request.destroy(new Error("oversized response"));
        });
        response.on("end", () => resolve({ status: response.statusCode ?? 0 }));
      },
    );
    request.on("timeout", () => request.destroy(new Error("webhook delivery timed out")));
    request.on("error", reject);
    request.end(body);
  });
}

// <chat-format>
// Plain-JS copy of lib/webhooks/chat-format.ts (G11); tests/webhooks/chat-format.test.ts keeps them in sync.
const CHAT_MAX_MESSAGE_LENGTH = 1900;

function chatTargetFor(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  if (host === "hooks.slack.com") return "slack";
  if ((host === "discord.com" || host === "discordapp.com") && parsed.pathname.startsWith("/api/webhooks/")) return "discord";
  if ((host === "outlook.office.com" || host === "outlook.office365.com") && parsed.pathname.startsWith("/webhook")) return "teams";
  return null;
}

function chatTextField(data, key) {
  const value = data[key];
  return typeof value === "string" && value.trim() ? value.trim().replace(/\s+/g, " ") : null;
}

function chatSummary(event, data) {
  if (event === "automation.message") {
    return ["[Agile]", chatTextField(data, "ticketKey"), chatTextField(data, "message")].filter(Boolean).join(" · ").slice(0, 1900);
  }
  const parts = [`[Agile] ${event}`];
  for (const part of [
    chatTextField(data, "key") ?? chatTextField(data, "ticketKey"),
    chatTextField(data, "title") ?? chatTextField(data, "name"),
    chatTextField(data, "statusName") ?? chatTextField(data, "status"),
  ]) {
    if (part) parts.push(part);
  }
  return parts.join(" · ").slice(0, CHAT_MAX_MESSAGE_LENGTH);
}

function chatBody(target, event, data) {
  const summary = chatSummary(event, data);
  if (target === "slack") {
    return JSON.stringify({ text: summary.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") });
  }
  if (target === "discord") {
    const content = summary.replace(/@(everyone|here)/gi, "@\u200b$1").slice(0, CHAT_MAX_MESSAGE_LENGTH);
    return JSON.stringify({ content, allowed_mentions: { parse: [] } });
  }
  return JSON.stringify({ text: summary });
}
// </chat-format>

async function handleWebhookDeliver(jobs) {
  let pendingFailure = null;
  for (const job of jobs) {
    const deliveryId = job.data && typeof job.data === "object" ? job.data.deliveryId : null;
    if (typeof deliveryId !== "string" || !/^[0-9a-f-]{36}$/i.test(deliveryId)) {
      throw new Error("webhook.deliver: deliveryId must be a uuid");
    }
    // Per-delivery advisory lock held across the post (mirrors lib
    // deliverById): concurrent duplicate jobs queue here, then observe the
    // settled row instead of sending a second time.
    const lockClient = await pool.connect();
    try {
      await lockClient.query("select pg_advisory_lock(hashtextextended($1, 0))", [`webhook-delivery:${deliveryId}`]);
      // Read and claim on the same connection that holds the advisory lock, so
      // a racing duplicate cannot see the pre-claim row and send twice.
      const { rows } = await lockClient.query(
        `SELECT d.attempts, d.status, d.event, d.payload, d.workspace_id, d.created_at, s.url, s.secret
       FROM webhook_deliveries d JOIN webhook_subscriptions s ON s.id = d.subscription_id WHERE d.id = $1`,
        [deliveryId],
      );
      const row = rows[0];
      if (!row || row.status === "delivered" || row.status === "failed") continue;
      // Claim-before-send under the advisory lock: bump attempts, then send.
      const claim = await lockClient.query(
        "UPDATE webhook_deliveries SET attempts = attempts + 1 WHERE id = $1 AND status = 'pending' RETURNING id",
        [deliveryId],
      );
      if (claim.rows.length === 0) continue;
      const attempts = row.attempts + 1;
      const fail = async (message, statusCode) => {
        const status = attempts >= WEBHOOK_MAX_ATTEMPTS ? "failed" : "pending";
        await pool.query("UPDATE webhook_deliveries SET attempts = $2, status = $3, last_status_code = $4, last_error = $5 WHERE id = $1", [
          deliveryId,
          attempts,
          status,
          statusCode,
          String(message).slice(0, 500),
        ]);
        // Do not throw here: one bad delivery must not abort the rest of the
        // batch. The first still-pending failure is rethrown after the loop
        // so pg-boss retries the batch (settled rows are skipped on retry).
        if (status === "pending" && !pendingFailure) pendingFailure = new Error(message);
      };
      let target;
      try {
        target = await assertWebhookUrl(row.url);
      } catch (error) {
        await fail(error.message, null);
        continue;
      }
      const chatTarget = chatTargetFor(row.url);
      const body = chatTarget
        ? chatBody(chatTarget, row.event, row.payload && typeof row.payload === "object" ? row.payload : {})
        : JSON.stringify({
            event: row.event,
            deliveryId,
            workspaceId: row.workspace_id,
            createdAt: new Date(row.created_at).toISOString(),
            data: row.payload,
          });
      let response;
      try {
        // Decryption inside the try: an undecryptable secret (e.g. after key
        // rotation) must settle through fail() like any other delivery
        // failure, not strand the row pending forever.
        const signature = crypto.createHmac("sha256", decryptWebhookSecret(row.secret)).update(body).digest("hex");
        response = await postWebhookPinned(target, body, {
          "x-agile-event": row.event,
          "x-agile-delivery": deliveryId,
          "x-agile-signature": `sha256=${signature}`,
        });
      } catch (error) {
        await fail(error.message, null);
        continue;
      }
      if (response.status >= 200 && response.status < 300) {
        await pool.query(
          "UPDATE webhook_deliveries SET attempts = $2, status = 'delivered', last_status_code = $3, last_error = NULL WHERE id = $1",
          [deliveryId, attempts, response.status],
        );
        logger.info({ deliveryId, status: response.status }, "webhook delivered");
      } else {
        await fail(`HTTP ${response.status}`, response.status);
      }
    } finally {
      await lockClient
        .query("select pg_advisory_unlock(hashtextextended($1, 0))", [`webhook-delivery:${deliveryId}`])
        .catch(() => undefined);
      lockClient.release();
    }
  }
  if (pendingFailure) throw pendingFailure;
}

/**
 * Replay pending notification emails whose original email.send job died
 * (SMTP outage longer than the queue retries). Without this hourly pass
 * those rows would stay email_pending forever in boss deployments.
 */
async function handleEmailCatchup(jobs) {
  await postJobRoute("/api/jobs/email-catchup", "email.catchup", "notification email catch-up done", jobs);
}

/** Meeting reminders run in the app (lib/meetings/notify.ts) via its internal route. */
async function handleMeetingReminders(jobs) {
  await postJobRoute("/api/jobs/meeting-reminders", "meeting.reminders", "meeting reminder scan done", jobs);
}

/** Due-date automations run in the app (lib/automations/due-scan.ts) via its internal route. */
async function handleAutomationDue(jobs) {
  await postJobRoute("/api/jobs/automation-due", "automation.due_scan", "due-date automation scan done", jobs);
}

/** Recurring-ticket schedules run in the app (lib/automations/schedule.ts) via its internal route. */
async function handleAutomationSchedule(jobs) {
  await postJobRoute("/api/jobs/automation-schedule", "automation.schedule", "schedule automation scan done", jobs);
}

/** Git backfill runs in the app (lib/integrations/backfill.ts) via its internal route. */
async function handleGitBackfill(jobs) {
  await postJobRoute("/api/jobs/git-backfill", "git.backfill", "git backfill done", jobs);
}

/** PR/MR link comments are posted by the app (lib/integrations/sync.ts). */
async function handleGitComment(jobs) {
  await postJobRoute("/api/jobs/git-comment", "git.comment", "git link comment done", jobs);
}

/** Cycle automation runs in the app (lib/sprints/cycle.ts) via its internal route. */
async function handleSprintCycles(jobs) {
  await postJobRoute("/api/jobs/sprint-cycles", "sprint.cycles", "sprint cycle automation done", jobs);
}

/**
 * Background video compression. The job is TypeScript shared with the app, so it
 * is a build artifact (`pnpm video:build`). Loading it validates the app
 * environment (lib/env.ts), so it happens at startup, not per job.
 */
function loadVideoJob() {
  if (!fs.existsSync(`${__dirname}/video-job.js`)) {
    logger.error("video-job.js is missing; run `pnpm video:build`. Video compression jobs will not be processed");
    return null;
  }
  return require("./video-job.js");
}

async function startVideoWorkers() {
  const video = loadVideoJob();
  if (!video) return;
  // `stately` must match lib/videos/queue.ts; whichever process runs first creates the queue.
  await boss.createQueue("video.process", { name: "video.process", policy: "stately" });
  // pg-boss 10 runs one batch per worker, so concurrency is the number of workers.
  for (let slot = 0; slot < video.MAX_CONCURRENT_ENCODES; slot += 1) {
    await boss.work("video.process", { batchSize: 1, includeMetadata: true }, traced("video.process", video.handleVideoJobs));
  }
}

/**
 * A video whose job is gone (expired past its retries, or never queued because
 * the app died) would show "optimizing" forever; mark it failed. Rows with a
 * live job are left alone however long the queue is.
 */
async function failStuckVideos(client) {
  const { rows } = await client.query("SELECT to_regclass('pgboss.job') AS name");
  const liveJob = rows[0]?.name
    ? `AND NOT EXISTS (SELECT 1 FROM pgboss.job j WHERE j.name = 'video.process'
         AND j.state IN ('created', 'retry', 'active') AND j.data->>'attachmentId' = a.id::text)`
    : "";
  const failed = await client.query(
    `UPDATE attachments a SET processing_status = 'failed'
     WHERE a.processing_status IN ('queued', 'processing') AND a.created_at < now() - interval '1 hour' ${liveJob}`,
  );
  if (failed.rowCount) logger.warn({ rows: failed.rowCount }, "stuck video processing marked failed");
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
  // Fail fast in production on missing/job secrets instead of failing every
  // job at runtime (jobSecret/totpEncKey throw with guidance; see above).
  jobSecret();
  totpEncKey();
  assertStorageSecret();
  boss.on("error", (error) => logger.error({ err: error }, "queue error"));
  await boss.start();
  // schedule() requires the queues to exist; create them explicitly so the
  // worker can start on a fresh database (send-only queues would otherwise
  // only appear after the app's first email). Idempotent if they exist.
  await boss.createQueue("email.send");
  await boss.createQueue("cleanup.expired");
  await boss.createQueue("cleanup.attachments");
  await boss.createQueue("notification.digest");
  await boss.createQueue("webhook.deliver");
  await boss.createQueue("email.catchup");
  await boss.createQueue("automation.due_scan");
  await boss.createQueue("automation.schedule");
  await boss.createQueue("sprint.cycles");
  await boss.createQueue("meeting.reminders");
  await boss.createQueue("git.backfill");
  await boss.createQueue("git.comment");
  await ensureBucket();
  // Poll fast and in batches: notification email is user-facing latency, and
  // the default fetch cadence let bursts of sign-in mails backlog for minutes.
  await boss.work("email.send", { batchSize: 10, pollingIntervalSeconds: 1 }, traced("email.send", handleEmail));
  await boss.work("email.catchup", traced("email.catchup", handleEmailCatchup));
  await boss.work("cleanup.expired", traced("cleanup.expired", handleCleanup));
  await boss.work("cleanup.attachments", traced("cleanup.attachments", handleOrphanAttachments));
  await boss.work("notification.digest", traced("notification.digest", handleDigest));
  await boss.work("webhook.deliver", traced("webhook.deliver", handleWebhookDeliver));
  await boss.work("automation.due_scan", traced("automation.due_scan", handleAutomationDue));
  await boss.work("automation.schedule", traced("automation.schedule", handleAutomationSchedule));
  await boss.work("sprint.cycles", traced("sprint.cycles", handleSprintCycles));
  await boss.work("meeting.reminders", traced("meeting.reminders", handleMeetingReminders));
  await boss.work("git.backfill", traced("git.backfill", handleGitBackfill));
  await boss.work("git.comment", traced("git.comment", handleGitComment));
  await startVideoWorkers();
  await boss.schedule("cleanup.expired", "17 3 * * *", {}, { tz: "UTC" });
  await boss.schedule("cleanup.attachments", "7 * * * *", {}, { tz: "UTC" });
  await boss.schedule("notification.digest", "0 * * * *", {}, { tz: "UTC" });
  await boss.schedule("email.catchup", "0 * * * *", {}, { tz: "UTC" });
  // Heartbeat for the Compose healthcheck: touched every 30s once ready;
  // a wedged worker stops touching it and the healthcheck goes red.
  const heartbeat = () => fs.writeFileSync("/tmp/worker-heartbeat", String(Date.now()));
  heartbeat();
  setInterval(heartbeat, 30_000);
  await boss.schedule("automation.due_scan", "30 7 * * *", {}, { tz: "UTC" });
  await boss.schedule("automation.schedule", "5 * * * *", {}, { tz: "UTC" });
  await boss.schedule("sprint.cycles", "15 5 * * *", {}, { tz: "UTC" });
  await boss.schedule("meeting.reminders", "37 * * * *", {}, { tz: "UTC" });
  logger.info("worker ready");
}

module.exports = {
  handleEmail,
  handleDigest,
  handleCleanup,
  handleOrphanAttachments,
  handleWebhookDeliver,
  handleEmailCatchup,
  handleAutomationDue,
  handleAutomationSchedule,
  handleGitBackfill,
  handleGitComment,
  handleMeetingReminders,
  handleSprintCycles,
  // Exported for tests/worker/security-sync.test.ts, which pins this copy of
  // the security rules against the TypeScript implementations in lib/.
  classifyIp,
  decryptWebhookSecret,
  jobSecret,
  totpEncKey,
  postJobRoute,
  assertStorageSecret,
  assertWebhookUrl,
};

if (require.main === module) {
  // "strict" keeps Node's default: an unhandled rejection still ends the process.
  initErrorReporting({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV,
    runtime: "worker",
    unhandledRejections: "strict",
  });
  main().catch(async (error) => {
    logger.error({ err: error }, "worker startup failed");
    // Hard-exit instead of lingering half-started: pools/sockets can hold
    // the event loop open, which would leave a zombie "running" worker.
    try {
      await boss.stop({ graceful: true, timeout: 5000 });
    } catch {}
    try {
      await pool.end();
    } catch {}
    await flushErrorReporting();
    process.exit(1);
  });
}
