import { chromium } from "playwright";
import crypto from "node:crypto";
import fs from "node:fs";
import pg from "pg";

export const BASE = "http://localhost:4000";
export const DB = "postgres://postgres:dev@127.0.0.1:55433/app_e2e";
export const AUTH_SECRET = "replace-with-a-random-secret-at-least-32-chars";

export const results = [];
export function step(name, fn) {
  try {
    return fn();
  } catch (e) {
    results.push({ name, ok: false, detail: e.message });
    console.log(`FAIL ${name} — ${e.message}`);
    return undefined;
  }
}
export async function run(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: detail ?? "" });
    console.log(`PASS ${name}${detail ? ` — ${String(detail).slice(0, 180)}` : ""}`);
    return true;
  } catch (e) {
    results.push({ name, ok: false, detail: e.message });
    console.log(`FAIL ${name} — ${e.message}`);
    return false;
  }
}
export function finish() {
  const fails = results.filter((r) => !r.ok);
  console.log(`\nSUMMARY: ${results.length - fails.length} passed, ${fails.length} failed`);
  fs.writeFileSync("/tmp/opencode/scen-results.json", JSON.stringify(results, null, 2));
  return fails.length === 0;
}

export async function signIn(email = "owner@example.test") {
  const ch = crypto.createHmac("sha256", AUTH_SECRET).update(`${email}:424242`).digest("hex");
  const th = crypto.createHash("sha256").update(crypto.randomBytes(32).toString("base64url")).digest("hex");
  const pool = new pg.Pool({ connectionString: DB });
  await pool.query("UPDATE login_codes SET used_at = now() WHERE email = $1 AND used_at IS NULL", [email]);
  await pool.query("INSERT INTO login_codes (email, code_hash, token_hash, expires_at) VALUES ($1,$2,$3,now()+interval '10 minutes')", [email, ch, th]);
  await pool.query("DELETE FROM rate_limits WHERE key LIKE 'login:%' OR key LIKE 'verify:%'");
  await pool.end();
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const res = await context.request.post(`${BASE}/api/auth/verify-code`, {
    data: { email, code: "424242" },
    headers: { Origin: BASE },
  });
  if (!res.ok()) throw new Error(`login ${email}: ${res.status()} ${await res.text()}`);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  return { browser, context, page };
}

export async function resetDb({ dataset = false } = {}) {
  const pool = new pg.Pool({ connectionString: "postgres://postgres:dev@127.0.0.1:55433/postgres" });
  await pool.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'app_e2e' AND pid <> pg_backend_pid()`);
  await pool.query("DROP DATABASE IF EXISTS app_e2e");
  await pool.query("CREATE DATABASE app_e2e");
  await pool.end();
  const { execSync } = await import("node:child_process");
  execSync(`${process.env.PNPM ?? "pnpm"} migrate`, { env: { ...process.env, DATABASE_URL: DB }, stdio: "pipe" });
  execSync(`${process.env.PNPM ?? "pnpm"} seed:base`, { env: { ...process.env, DATABASE_URL: DB }, stdio: "pipe" });
  if (dataset) {
    execSync(`node -r dotenv/config import.js --source jira --input scripts/jira-dataset/import.csv --workspace demo --user owner@example.test --create-users --report-dir data/jira-dataset`, {
      env: { ...process.env, DATABASE_URL: DB },
      stdio: "pipe",
    });
  }
}

export async function drag(page, handle, target) {
  await handle.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  await handle.hover();
  const s = await handle.boundingBox();
  const d = await target.boundingBox();
  if (!s || !d) throw new Error("no drag bbox");
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
  await page.mouse.down();
  await page.mouse.move(s.x + s.width / 2 + 12, s.y + s.height / 2 + 12, { steps: 3 });
  await page.waitForTimeout(250);
  await page.mouse.move((s.x + d.x) / 2, d.y + 80, { steps: 10 });
  await page.mouse.move(d.x + d.width / 2, d.y + 40, { steps: 30 });
  await page.waitForTimeout(400);
  await page.mouse.up();
}

export async function choose(page, btnRe, option) {
  await page.getByRole("button", { name: btnRe }).first().click();
  await page.waitForTimeout(250);
  const re = new RegExp(`\\b${option}\\b`);
  const target = page.getByRole("menuitemradio", { name: re }).or(page.getByRole("option", { name: re })).first();
  await target.scrollIntoViewIfNeeded();
  await target.click();
  await page.waitForTimeout(250);
}

export async function createTicket(page, { summary, type, priority, estimate, sprint }) {
  await page.getByRole("button", { name: "Create Ticket", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: /New ticket in/ });
  await dialog.getByLabel("Summary").fill(summary);
  if (type) {
    await dialog.getByLabel("Type").first().click(); await page.waitForTimeout(200);
    await page.getByRole("option", { name: type, exact: true }).first().click(); await page.waitForTimeout(150);
  }
  if (priority) {
    await dialog.getByLabel("Priority").first().click(); await page.waitForTimeout(200);
    await page.getByRole("option", { name: priority, exact: true }).first().click(); await page.waitForTimeout(150);
  }
  if (estimate != null) {
    await dialog.getByText("Estimate (points)").first().click(); await page.waitForTimeout(200);
    await page.getByText(`${estimate} ${estimate === 1 ? "point" : "points"}`, { exact: true }).first().click(); await page.waitForTimeout(150);
  }
  if (sprint) {
    await dialog.getByLabel("Sprint").first().click(); await page.waitForTimeout(200);
    await page.getByText(sprint, { exact: true }).last().click({ force: true }); await page.waitForTimeout(150);
  }
  await dialog.getByRole("button", { name: "Create ticket" }).click();
  await dialog.waitFor({ state: "hidden", timeout: 12000 });
}
