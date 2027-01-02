import { expect, test } from "playwright/test";
import { clearRateLimits } from "./fixtures";

/** Override MAILPIT_URL when the dev stack publishes Mailpit HTTP on another port. */
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:11125";
const LOGIN_EMAIL = "owner@example.test";

// Mailpit v1 API response shapes (fields are uppercase).
interface MailpitRecipient {
  Address: string;
}
interface MailpitMessageSummary {
  ID: string;
  Created: string;
  To: MailpitRecipient[];
}
interface MailpitMessageList {
  messages?: MailpitMessageSummary[];
}
interface MailpitMessageBody {
  Text?: string;
  HTML?: string;
}

/**
 * Reads the newest Mailpit message for the address and extracts its 6-digit
 * code. Returns null while the email has not arrived yet.
 */
async function latestCodeFor(email: string, since: number): Promise<string | null> {
  const list = (await (await fetch(`${MAILPIT}/api/v1/messages?limit=1`)).json()) as MailpitMessageList;
  const msg = (list.messages ?? [])[0];
  if (!msg) return null;
  if (!(msg.To ?? []).some((t) => t.Address === email)) return null;
  if (new Date(msg.Created).getTime() < since) return null;
  const body = (await (await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`)).json()) as MailpitMessageBody;
  const text = String(body.Text ?? body.HTML ?? "");
  const match = text.match(/\b(\d{6})\b/);
  return match ? match[1] : null;
}

/** True if the newest Mailpit message is for any address containing `needle`. */
async function newestMessageMatches(needle: string): Promise<boolean> {
  const list = (await (await fetch(`${MAILPIT}/api/v1/messages?limit=1`)).json()) as MailpitMessageList;
  const msg = (list.messages ?? [])[0];
  if (!msg) return false;
  return (msg.To ?? []).some((t) => String(t.Address).includes(needle));
}

test("sign in with an email code", async ({ page }) => {
  const startedAt = Date.now();

  await page.goto("/login");
  await page.fill("#login-email", LOGIN_EMAIL);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/login\/code/);

  // The code travels through the worker (pg-boss → SMTP → Mailpit); allow up to 30s.
  let code: string | null = null;
  for (let i = 0; i < 60 && !code; i++) {
    code = await latestCodeFor(LOGIN_EMAIL, startedAt);
    if (!code) await page.waitForTimeout(500);
  }
  expect(code, "the sign-in code email should arrive in Mailpit").not.toBeNull();

  // Every spec shares one verify bucket (the app ignores X-Forwarded-For outside
  // the proxied stack), and the rate-limit specs deliberately fill it — clear it
  // so their leftovers cannot decide whether this one may enter its code.
  await clearRateLimits("verify:ip:");
  const box = page.locator('[data-slot="otp-box"]').first();
  await box.click();
  await page.keyboard.type(code as string, { delay: 30 });
  // OtpInput auto-submits when the last digit lands; do not click "Continue".
  // The landing restores the last visited workspace, which another spec may have
  // just created, so accept any workspace slug rather than only demo.
  await expect(page).toHaveURL(/\/w\/[^/]+(\/p\/[A-Z0-9-]+)?$/, { timeout: 15_000 });
  // With nothing remembered the picker is shown again (the single-workspace auto-skip is gone),
  // so wait for either landing shape, then open the workspace the way a user would.
  const shell = page.getByRole("link", { name: /Demo Owner/ }).first();
  const pickerLink = page.getByRole("link", { name: /Demo Engineering/ }).first();
  await expect(shell.or(pickerLink).first()).toBeVisible({ timeout: 15_000 });
  if ((await shell.count()) === 0) await pickerLink.click();
  await expect(shell).toBeVisible();
});

test("an unknown email reaches the same code page and sends no email", async ({ page }) => {
  const address = `nobody-${Date.now()}@example.test`;

  await page.goto("/login");
  await page.fill("#login-email", address);
  await page.click('button[type="submit"]');
  // The flow is identical whether or not the address exists: no error, same page.
  await page.waitForURL(/\/login\/code/);
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  await expect.poll(() => newestMessageMatches("nobody-"), { timeout: 5_000, intervals: [500] }).toBeFalsy();
});
