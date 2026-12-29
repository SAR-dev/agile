import { execFileSync } from "node:child_process";
import { Client } from "pg";
import { type BrowserContext, expect } from "playwright/test";
import { SEED_IDS } from "../db/seed-ids";
import { codeHash, newToken, sha256Hex } from "../lib/auth/crypto";
import { generateTotpCode } from "../lib/auth/totp";
import { now } from "../lib/time";
import { TEST_DATABASE_URL } from "./db-guard";
import { clearRateLimits } from "./fixtures";
export const LOGIN_EMAIL = "owner@example.test";
const LOGIN_CODE = "424242";

/**
 * Signs in by writing a login code straight into the dev database and redeeming it,
 * so these specs need the app and the database but not Mailpit. Dev database only.
 */
export async function signInAs(context: BrowserContext, baseURL: string, email: string): Promise<void> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query("DELETE FROM login_codes WHERE email = $1", [email]);
    // Ticket the fixture code a while ago so it does not block a later real
    // login-code request from the login spec via the 60-second resend cooldown.
    const issuedAt = new Date(now().getTime() - 2 * 60 * 1000);
    await client.query(
      `INSERT INTO login_codes (email, code_hash, token_hash, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [email, codeHash(email, LOGIN_CODE), sha256Hex(newToken()), new Date(now().getTime() + 10 * 60 * 1000), issuedAt],
    );
  } finally {
    await client.end();
  }

  // The app ignores X-Forwarded-For outside the proxied stack, so all test
  // sign-ins share one rate-limit bucket. Clear it to keep specs independent.
  await clearRateLimits("verify:ip:");
  const response = await context.request.post(`${baseURL}/api/auth/verify-code`, {
    data: { email, code: LOGIN_CODE },
    headers: { Origin: baseURL },
  });
  if (!response.ok()) throw new Error(`Could not start a session as ${email}: ${await response.text()}`);
}

export async function signIn(context: BrowserContext, baseURL: string): Promise<void> {
  await signInAs(context, baseURL, LOGIN_EMAIL);
}

/**
 * Navigate and wait for the app to settle. The production build responds so
 * fast that interactions can otherwise run before React hydrates, which loses
 * typed text and clicks.
 */
export async function gotoReady(page: import("playwright/test").Page, path: string): Promise<import("playwright/test").Response | null> {
  const response = await page.goto(path);
  // Best effort: a page with in-flight background uploads may never go idle,
  // and interactive specs assert on the UI they need anyway.
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
  return response;
}

/**
 * Finish any active sprint left by an earlier run so this spec can start its own.
 * Dev database only; does not touch other workspaces.
 */
export async function clearActiveSprints(): Promise<void> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      `UPDATE sprints SET state = 'completed', completed_at = now()
       WHERE state = 'active' AND project_id IN (SELECT id FROM projects WHERE key = 'DEMO')`,
    );
  } finally {
    await client.end();
  }
}

/** Create a 2FA-enabled system admin with no workspace memberships; returns the TOTP secret. */
export async function createSystemAdmin(email: string): Promise<string> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query("INSERT INTO users (email, name) VALUES ($1, 'E2E System Admin') ON CONFLICT (email) DO NOTHING", [email]);
    await client.query("INSERT INTO user_settings (user_id) SELECT id FROM users WHERE email = $1 ON CONFLICT DO NOTHING", [email]);
    await client.query("UPDATE users SET system_role = 'admin' WHERE email = $1", [email]);
  } finally {
    await client.end();
  }
  const output = execFileSync("node", ["cli.js", "setup-admin-2fa", "--email", email, "--reset", "true"], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    encoding: "utf8",
  });
  const secret = /secret=([A-Z2-7]+)/.exec(output)?.[1];
  if (!secret) throw new Error(`No TOTP secret in CLI output: ${output}`);
  return secret;
}

/** Sign in as a system admin, completing the TOTP step (admin created with 2FA enrolled). */
export async function signInAsAdmin(context: BrowserContext, baseURL: string, email: string, secret: string): Promise<void> {
  await signInAs(context, baseURL, email);
  const response = await context.request.post(`${baseURL}/api/auth/2fa/verify`, {
    data: { code: generateTotpCode(secret) },
    headers: { Origin: baseURL },
  });
  if (!response.ok()) throw new Error(`2FA failed: ${await response.text()}`);
}

/** Create a workspace with no membership rows, to prove admin cross-workspace access. */
export async function createWorkspaceWithoutMembership(slug: string): Promise<void> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      `INSERT INTO workspaces (id, slug, name, created_by)
       SELECT gen_random_uuid(), $1, 'Unowned Workspace', id FROM users ORDER BY created_at LIMIT 1
       ON CONFLICT (slug) DO NOTHING`,
      [slug],
    );
  } finally {
    await client.end();
  }
}

/** Give a seeded user a specific access level on the demo wiki space. */
export async function setWikiAccess(email: string, access: "none" | "view" | "edit" | "admin"): Promise<void> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      `INSERT INTO space_members (space_id, user_id, access)
       SELECT $3::uuid, id, $2 FROM users WHERE email = $1
       ON CONFLICT (space_id, user_id) DO UPDATE SET access = EXCLUDED.access`,
      [email, access, SEED_IDS.space],
    );
  } finally {
    await client.end();
  }
}

/** Create a user who belongs to a different workspace, to test cross-workspace access. */
export async function createForeignMember(email: string): Promise<void> {
  const slug = `other-${Date.now()}`;
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query("INSERT INTO users (email, name) VALUES ($1, 'E2E Outsider') ON CONFLICT (email) DO NOTHING", [email]);
    await client.query("INSERT INTO user_settings (user_id) SELECT id FROM users WHERE email = $1 ON CONFLICT DO NOTHING", [email]);
    await client.query(
      `INSERT INTO workspaces (id, slug, name, created_by)
       SELECT gen_random_uuid(), $2, 'Other Workspace', id FROM users WHERE email = $1
       ON CONFLICT (slug) DO NOTHING`,
      [email, slug],
    );
    await client.query(
      `INSERT INTO memberships (workspace_id, user_id, role, joined_at)
       SELECT w.id, u.id, 'owner', now() FROM workspaces w JOIN users u ON u.email = $1 WHERE w.slug = $2
       ON CONFLICT (workspace_id, user_id) DO NOTHING`,
      [email, slug],
    );
  } finally {
    await client.end();
  }
}

/** Create an ticket with `C`, a summary and Enter; returns the new key. */
export async function createTicketWithKeyboard(page: import("playwright/test").Page, summary: string): Promise<string> {
  await page.goto("/w/demo/p/DEMO/board");
  // The shortcut listener attaches during hydration; wait for the shell to be live.
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("c");

  const dialog = page.getByRole("dialog", { name: /New ticket in/ });
  try {
    await dialog.waitFor({ state: "visible", timeout: 8_000 });
  } catch {
    // The shortcut listener sometimes attaches late during dev HMR.
    await page
      .getByRole("button", { name: /\+ Create/ })
      .first()
      .click();
    await dialog.waitFor({ state: "visible" });
  }
  await page.getByLabel("Summary").fill(summary);
  await page.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });

  const toast = (await page.getByText(/DEMO-\d+ created/).textContent()) ?? "";
  const key = toast.match(/DEMO-\d+/)?.[0];
  if (!key) throw new Error(`No ticket key in "${toast}"`);
  return key;
}

/**
 * A valid 4-character project key (^[A-Z][A-Z0-9]{1,3}$) that is unique per
 * run: project keys are limited to 4 characters, so scratch-project specs
 * build them from a one-letter prefix plus a base-36 timestamp tail.
 */
export function newProjectKey(prefix: string): string {
  return `${prefix}${Date.now().toString(36).slice(-3).toUpperCase()}`;
}

/** Create a throwaway project in the demo workspace; returns its 4-character key. */
export async function createProject(page: import("playwright/test").Page): Promise<string> {
  const key = newProjectKey("L");
  await gotoReady(page, "/w/demo/projects");
  await page.getByRole("button", { name: "Create project" }).click();
  const dialog = page.getByRole("dialog", { name: "Create project" });
  await dialog.getByLabel("Name").fill(`Lifecycle ${key}`);
  await dialog.getByLabel("Key").fill(key);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Project created")).toBeVisible();
  return key;
}
