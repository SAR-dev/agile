import { Client } from "pg";
import type { BrowserContext } from "playwright/test";
import { codeHash, newToken, sha256Hex } from "../lib/auth/crypto";
import { now } from "../lib/time";

const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://postgres:dev@localhost:55432/app";
export const LOGIN_EMAIL = "owner@example.test";
const LOGIN_CODE = "424242";

/**
 * Signs in by writing a login code straight into the dev database and redeeming it,
 * so these specs need the app and the database but not Mailpit. Dev database only.
 */
export async function signIn(context: BrowserContext, baseURL: string): Promise<void> {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query("DELETE FROM login_codes WHERE email = $1", [LOGIN_EMAIL]);
    await client.query(
      `INSERT INTO login_codes (email, code_hash, token_hash, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [LOGIN_EMAIL, codeHash(LOGIN_EMAIL, LOGIN_CODE), sha256Hex(newToken()), new Date(now().getTime() + 10 * 60 * 1000), now()],
    );
  } finally {
    await client.end();
  }

  const response = await context.request.post(`${baseURL}/api/auth/verify-code`, {
    data: { email: LOGIN_EMAIL, code: LOGIN_CODE },
    headers: { Origin: baseURL },
  });
  if (!response.ok()) throw new Error(`Could not start a session: ${await response.text()}`);
}

/** Create an issue with `C`, a summary and Enter; returns the new key. */
export async function createIssueWithKeyboard(page: import("playwright/test").Page, summary: string): Promise<string> {
  await page.goto("/w/demo/p/DEMO/board");
  // The shortcut listener attaches during hydration; wait for the shell to be live.
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("c");

  const dialog = page.getByRole("dialog", { name: /New issue in/ });
  await dialog.waitFor({ state: "visible" });
  await page.getByLabel("Summary").fill(summary);
  await page.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });

  const toast = (await page.getByText(/DEMO-\d+ created/).textContent()) ?? "";
  const key = toast.match(/DEMO-\d+/)?.[0];
  if (!key) throw new Error(`No issue key in "${toast}"`);
  return key;
}
