#!/usr/bin/env node

require("dotenv").config();

const crypto = require("node:crypto");
const nodemailer = require("nodemailer");
const { authenticator } = require("otplib");
const pino = require("pino");
const { Pool } = require("pg");

const logger = pino({
  level: process.env.NODE_ENV === "test" ? "silent" : "info",
  redact: { paths: ["email", "token", "code", "password", "secret", "inviteUrl"], remove: true },
});

const DEV_AUTH_SECRET = "dev-only-auth-secret-change-me";
const DEV_TOTP_ENC_KEY = "dev-only-totp-encryption-key-change-me-000000";

// Mirrors lib/env.ts: in production the published development defaults are
// refused at the point of use instead of silently encrypting/hashing with a
// known key. Checked lazily so `cli.js help` still works without secrets.
function requireSecret(value, devDefault, name) {
  if (process.env.NODE_ENV === "production" && (!value || value === devDefault)) {
    throw new Error(`${name} must be set to a real secret in production (see docs/env.md)`);
  }
  return value || devDefault;
}
function authSecret() {
  return requireSecret(process.env.AUTH_SECRET, DEV_AUTH_SECRET, "AUTH_SECRET");
}
function totpEncKey() {
  return requireSecret(process.env.TOTP_ENC_KEY, DEV_TOTP_ENC_KEY, "TOTP_ENC_KEY");
}
const databaseUrl = process.env.DATABASE_URL || "postgres://postgres:dev@localhost:55432/app";
const appUrl = (process.env.APP_URL || "http://localhost:4000").replace(/\/$/, "");
const from = process.env.SMTP_FROM || "Agile <no-reply@example.test>";
const smtpPort = Number(process.env.SMTP_PORT || 11025);
const pool = new Pool({ connectionString: databaseUrl, max: 1 });

const LOCAL_SMTP_HOSTS = new Set(["localhost", "127.0.0.1", "mailpit", "host.docker.internal"]);
const smtpHost = process.env.SMTP_HOST || "localhost";

const transport = nodemailer.createTransport({
  host: smtpHost,
  port: smtpPort,
  secure: smtpPort === 465,
  requireTLS: smtpPort !== 465 && !LOCAL_SMTP_HOSTS.has(smtpHost.toLowerCase()),
  auth: process.env.SMTP_USER && process.env.SMTP_PASS ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
});

const usage = `Usage:
  node cli.js create-workspace --name <name> --owner-email <email> --owner-name <name>
  node cli.js test-email --to <email>
  node cli.js promote-admin --email <email>
  node cli.js demote-admin --email <email>
  node cli.js admin-memberships
  node cli.js set-owner --workspace <slug> --email <email> [--name <name>]
  node cli.js remove-admin-memberships --email <email>
  node cli.js setup-admin-2fa --email <email> [--reset true]
  node cli.js import --source jira|confluence --input <dir> --workspace <slug> [--dry-run]`;

/** The importer is TypeScript; the image ships it as a single bundled import.js. */
async function runImportCommand(argv) {
  let runImport;
  try {
    ({ runImport } = require("./import.js"));
  } catch {
    throw new Error("The import bundle is missing. Build it with `pnpm import:build` (the Docker image includes it).");
  }
  process.exitCode = await runImport(argv);
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const args = {};
  for (let index = 0; index < rest.length; index += 1) {
    const flag = rest[index];
    if (!flag.startsWith("--")) throw new Error(`Unexpected argument: ${flag}`);
    const value = rest[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`Missing value for ${flag}`);
    args[flag.slice(2)] = value;
    index += 1;
  }
  return { command, args };
}

function requireArgs(args, keys) {
  for (const key of keys) {
    const value = args[key];
    if (typeof value !== "string" || value.trim() === "") throw new Error(`Missing --${key}\n${usage}`);
  }
}

function escapeHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function uniqueSlug(client, name) {
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "workspace";
  for (let suffix = 1; ; suffix += 1) {
    const slug = suffix === 1 ? base : `${base}-${suffix}`;
    const existing = await client.query("SELECT 1 FROM workspaces WHERE slug = $1", [slug]);
    if (existing.rowCount === 0) return slug;
  }
}

async function createWorkspace(args) {
  requireArgs(args, ["name", "owner-email", "owner-name"]);
  const name = args.name.trim();
  const ownerName = args["owner-name"].trim();
  const email = args["owner-email"].trim().toLowerCase();
  if (name.length > 80 || ownerName.length === 0 || ownerName.length > 80) throw new Error("Invalid workspace or owner name");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Invalid owner email");

  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT id, system_role, deactivated_at FROM users WHERE email = $1", [email]);
    if (found.rows[0]?.deactivated_at) throw new Error("Owner account is deactivated");
    if (found.rows[0]?.system_role === "admin") throw new Error("A system admin can't be a workspace owner. Use a different email.");

    let userId = found.rows[0]?.id;
    if (!userId) {
      const created = await client.query("INSERT INTO users (email, name) VALUES ($1, $2) RETURNING id", [email, ownerName]);
      userId = created.rows[0].id;
    }

    const slug = await uniqueSlug(client, name);
    const workspace = await client.query("INSERT INTO workspaces (slug, name, created_by) VALUES ($1, $2, $3) RETURNING id", [
      slug,
      name,
      userId,
    ]);
    await client.query("INSERT INTO memberships (workspace_id, user_id, role, joined_at) VALUES ($1, $2, 'owner', now())", [
      workspace.rows[0].id,
      userId,
    ]);
    await client.query(
      "INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at, setup) VALUES ($1, $2, 'owner', $3, $4, now() + interval '7 days', true)",
      [workspace.rows[0].id, email, tokenHash, userId],
    );
    await client.query("COMMIT");

    const setupUrl = `${appUrl}/invite/${token}`;
    const safeName = escapeHtml(name);
    // The workspace and invite are committed: a mail failure must not fail the
    // command (same rule as the app). The operator can resend the invite.
    try {
      await transport.sendMail({
        from,
        to: email,
        subject: `Set up ${name}`,
        text: `Your workspace ${name} is ready. Open this one-time setup link: ${setupUrl}\nIt expires in 7 days.\n`,
        html: `<p style="font-family: sans-serif; font-size: 14px;">Your workspace <strong>${safeName}</strong> is ready. <a href="${setupUrl}">Complete setup</a>. The link expires in 7 days.</p>\n`,
      });
      logger.info({ email, workspace: slug, workspaceId: workspace.rows[0].id }, "workspace created and setup email sent");
    } catch (mailError) {
      logger.warn({ err: mailError, email, workspace: slug }, "workspace created but the setup email could not be sent");
    }
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function testEmail(args) {
  requireArgs(args, ["to"]);
  const email = args.to.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Invalid recipient email");
  await transport.sendMail({
    from,
    to: email,
    subject: "Test email",
    text: "This is a test email from your Agile instance. No action is required.\n",
    html: '<p style="font-family: sans-serif; font-size: 14px;">This is a test email from your Agile instance. No action is required.</p>\n',
  });
  logger.info({ email, template: "test" }, "test email sent");
}

async function setSystemAdmin(args, role) {
  requireArgs(args, ["email"]);
  const email = args.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Invalid email");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Demotions lock every active admin row first (in id order, so two runs cannot deadlock). A concurrent demotion
    // then waits here and re-reads the committed state, so the last-admin check below cannot be passed by both.
    if (role === "user") {
      await client.query("SELECT id FROM users WHERE system_role = 'admin' AND deactivated_at IS NULL ORDER BY id FOR UPDATE");
    }
    const found = await client.query("SELECT id, system_role, deactivated_at FROM users WHERE email = $1", [email]);
    if (!found.rows[0]) throw new Error("No user with that email");
    if (found.rows[0].deactivated_at) throw new Error("The account is deactivated");
    if (role === "admin" && found.rows[0].system_role === "admin") throw new Error("Already a system admin");
    if (role === "user") {
      if (found.rows[0].system_role !== "admin") throw new Error("Not a system admin");
      const admins = await client.query("SELECT count(*)::int AS n FROM users WHERE system_role = 'admin' AND deactivated_at IS NULL");
      if (admins.rows[0].n <= 1) throw new Error("The last system admin cannot be demoted");
    }
    if (role === "admin" && found.rows[0].system_role !== "admin") {
      // System admins hold no memberships; promoting a member would leave the
      // forbidden rows behind (db/migrations/0037_admin_no_memberships.sql).
      const held = await client.query(
        "SELECT w.slug FROM memberships m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = $1 ORDER BY w.slug",
        [found.rows[0].id],
      );
      if (held.rows.length > 0) {
        const slugs = held.rows.map((row) => row.slug).join(", ");
        throw new Error(`Remove this user's workspace memberships first: system admins hold none. Member of: ${slugs}`);
      }
    }

    await client.query("UPDATE users SET system_role = $1, updated_at = now() WHERE id = $2", [role, found.rows[0].id]);
    await client.query(
      `INSERT INTO admin_audit (actor_id, action, target_type, target_id, detail)
       VALUES (NULL, $1, 'user', $2, $3::jsonb)`,
      [role === "admin" ? "admin:promote" : "admin:demote", found.rows[0].id, JSON.stringify({ email, source: "cli", role })],
    );
    await client.query("COMMIT");
    logger.info({ email, role, source: "cli" }, "system admin role changed");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

const SOLE_OWNER = `NOT EXISTS (
  SELECT 1 FROM memberships o JOIN users ou ON ou.id = o.user_id
  WHERE o.workspace_id = m.workspace_id AND o.role = 'owner'
    AND ou.system_role <> 'admin' AND ou.deactivated_at IS NULL)`;

/** Read-only: the memberships that break the "system admins join no workspace" rule. */
async function listAdminMemberships() {
  const found = await pool.query(
    `SELECT u.email, w.slug, m.role, m.role = 'owner' AND ${SOLE_OWNER} AS sole_owner
     FROM memberships m
     JOIN users u ON u.id = m.user_id
     JOIN workspaces w ON w.id = m.workspace_id
     WHERE u.system_role = 'admin'
     ORDER BY u.email, w.slug`,
  );
  if (found.rows.length === 0) {
    process.stdout.write("No system admin holds a workspace membership.\n");
    return;
  }
  for (const row of found.rows) {
    const note = row.sole_owner ? "  (no other active owner: run set-owner first)" : "";
    process.stdout.write(`${row.email}  ${row.slug}  ${row.role}${note}\n`);
  }
}

/** Makes a non-admin an owner, creating the account if --name is given. */
async function setOwner(args) {
  requireArgs(args, ["workspace", "email"]);
  const slug = args.workspace.trim();
  const email = args.email.trim().toLowerCase();
  const name = args.name?.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Invalid email");
  if (name && name.length > 80) throw new Error("Invalid name");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const workspace = await client.query("SELECT id FROM workspaces WHERE slug = $1", [slug]);
    if (!workspace.rows[0]) throw new Error("No workspace with that slug");
    const found = await client.query("SELECT id, system_role, deactivated_at FROM users WHERE email = $1", [email]);
    if (found.rows[0]?.system_role === "admin") throw new Error("A system admin can't be a workspace owner. Use a different email.");
    if (found.rows[0]?.deactivated_at) throw new Error("The account is deactivated");
    let userId = found.rows[0]?.id;
    if (!userId) {
      if (!name) throw new Error("No user with that email; pass --name to create the account");
      const created = await client.query("INSERT INTO users (email, name) VALUES ($1, $2) RETURNING id", [email, name]);
      userId = created.rows[0].id;
    }
    await client.query(
      `INSERT INTO memberships (workspace_id, user_id, role, joined_at) VALUES ($1, $2, 'owner', now())
       ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = 'owner'`,
      [workspace.rows[0].id, userId],
    );
    await client.query(
      `INSERT INTO admin_audit (actor_id, action, target_type, target_id, detail)
       VALUES (NULL, 'workspace:set-owner', 'workspace', $1, $2::jsonb)`,
      [workspace.rows[0].id, JSON.stringify({ email, slug, source: "cli" })],
    );
    await client.query("COMMIT");
    process.stdout.write(`${email} is now an owner of ${slug}. They sign in with an emailed code.\n`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** Takes a system admin out of every workspace. All or nothing; never leaves a workspace without an owner. */
async function removeAdminMemberships(args) {
  requireArgs(args, ["email"]);
  const email = args.email.trim().toLowerCase();

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT id, system_role FROM users WHERE email = $1", [email]);
    const user = found.rows[0];
    if (!user) throw new Error("No user with that email");
    if (user.system_role !== "admin") throw new Error("Not a system admin");

    // Lock the owner rows so another owner cannot leave while we check.
    await client.query(
      `SELECT 1 FROM memberships WHERE role = 'owner'
         AND workspace_id IN (SELECT workspace_id FROM memberships WHERE user_id = $1)
       ORDER BY workspace_id, user_id FOR UPDATE`,
      [user.id],
    );
    const orphaned = await client.query(
      `SELECT w.slug FROM memberships m JOIN workspaces w ON w.id = m.workspace_id
       WHERE m.user_id = $1 AND m.role = 'owner' AND ${SOLE_OWNER} ORDER BY w.slug`,
      [user.id],
    );
    if (orphaned.rows.length > 0) {
      const slugs = orphaned.rows.map((row) => row.slug).join(", ");
      throw new Error(`Give these workspaces another owner first (set-owner): ${slugs}`);
    }

    const rules = await client.query(
      `SELECT w.slug, r.name FROM automation_rules r JOIN workspaces w ON w.id = r.workspace_id
       WHERE r.enabled AND COALESCE(r.actor_id, r.created_by) = $1 ORDER BY w.slug, r.name`,
      [user.id],
    );
    const removed = await client.query("DELETE FROM memberships WHERE user_id = $1", [user.id]);
    await client.query("DELETE FROM project_members WHERE user_id = $1", [user.id]);
    await client.query("DELETE FROM space_members WHERE user_id = $1", [user.id]);
    await client.query("UPDATE invites SET revoked_at = now() WHERE email = $1 AND accepted_at IS NULL AND revoked_at IS NULL", [email]);
    await client.query("UPDATE api_tokens SET revoked_at = now() WHERE created_by = $1 AND revoked_at IS NULL", [user.id]);
    await client.query("UPDATE user_settings SET feed_token_hash = NULL WHERE user_id = $1", [user.id]);
    await client.query(
      `INSERT INTO admin_audit (actor_id, action, target_type, target_id, detail)
       VALUES (NULL, 'admin:remove-memberships', 'user', $1, $2::jsonb)`,
      [user.id, JSON.stringify({ email, memberships: removed.rowCount, source: "cli" })],
    );
    await client.query("COMMIT");

    process.stdout.write(`Removed ${removed.rowCount} workspace membership(s) from ${email}.\n`);
    for (const rule of rules.rows) {
      process.stdout.write(`Reassign automation rule "${rule.name}" in ${rule.slug}: it will stop running.\n`);
    }
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function encryptSecret(plain) {
  const key = crypto.createHash("sha256").update(totpEncKey()).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randomRecoveryCode() {
  let code = "";
  for (let index = 0; index < 10; index += 1) code += RECOVERY_ALPHABET[crypto.randomInt(RECOVERY_ALPHABET.length)];
  return code;
}
function recoveryHash(userId, code) {
  return crypto.createHmac("sha256", authSecret()).update(`recovery:${userId}:${code}`).digest("hex");
}

async function setupAdmin2fa(args) {
  requireArgs(args, ["email"]);
  const email = args.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Invalid email");
  const reset = args.reset === "true";

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT id, system_role, deactivated_at, totp_enabled FROM users WHERE email = $1", [email]);
    const user = found.rows[0];
    if (!user) throw new Error("No user with that email");
    if (user.system_role !== "admin") throw new Error("Only system admins can use this command");
    if (user.deactivated_at) throw new Error("The account is deactivated");
    if (user.totp_enabled && !reset) throw new Error("2FA is already enabled; pass --reset true to replace it");

    const secret = authenticator.generateSecret();
    const codes = Array.from({ length: 10 }, () => randomRecoveryCode());
    await client.query(
      "UPDATE users SET totp_secret_enc = $1, totp_enabled = true, totp_last_used_step = NULL, updated_at = now() WHERE id = $2",
      [encryptSecret(secret), user.id],
    );
    await client.query("DELETE FROM recovery_codes WHERE user_id = $1", [user.id]);
    for (const code of codes) {
      await client.query("INSERT INTO recovery_codes (user_id, code_hash) VALUES ($1, $2)", [user.id, recoveryHash(user.id, code)]);
    }
    await client.query(
      `INSERT INTO admin_audit (actor_id, action, target_type, target_id, detail)
       VALUES (NULL, 'admin:2fa-setup', 'user', $1, $2::jsonb)`,
      [user.id, JSON.stringify({ email, reset })],
    );
    await client.query("COMMIT");

    process.stdout.write(`2FA enabled for ${email}\n`);
    process.stdout.write(`Authenticator URI: ${authenticator.keyuri(email, "Agile", secret)}\n`);
    process.stdout.write(`Recovery codes (shown once): ${codes.join(" ")}\n`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function main() {
  const argv = process.argv.slice(2);
  // The importer has boolean flags, so it parses its own arguments.
  if (argv[0] === "import") return runImportCommand(argv.slice(1));
  const { command, args } = parseArgs(argv);
  if (command === "--help" || command === "help") {
    process.stdout.write(`${usage}\n`);
    return;
  }
  if (command === "create-workspace") return createWorkspace(args);
  if (command === "test-email") return testEmail(args);
  if (command === "promote-admin") return setSystemAdmin(args, "admin");
  if (command === "demote-admin") return setSystemAdmin(args, "user");
  if (command === "setup-admin-2fa") return setupAdmin2fa(args);
  if (command === "admin-memberships") return listAdminMemberships();
  if (command === "set-owner") return setOwner(args);
  if (command === "remove-admin-memberships") return removeAdminMemberships(args);
  throw new Error(`Unknown command: ${command ?? ""}\n${usage}`);
}

main()
  .catch((error) => {
    logger.error({ err: error }, "cli command failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
