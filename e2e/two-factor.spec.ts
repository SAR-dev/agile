import { type BrowserContext, expect, type Page, test } from "playwright/test";
import { generateTotpCode } from "../lib/auth/totp";
import { clearRateLimits, clearTotpLastUsedStep, createPlainUser } from "./fixtures";
import { signInAs } from "./helpers";

async function enableTwoFactor(page: Page, email: string): Promise<{ secret: string; codes: string[] }> {
  await page.goto("/account/security");
  const response = page.waitForResponse((item) => item.url().endsWith("/api/auth/2fa/setup"));
  await page.getByRole("button", { name: "Enable two-factor" }).click();
  const setup = (await (await response).json()) as { data: { secret: string } };
  const secret = setup.data.secret;

  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("group", { name: "Confirmation code" }).locator('[data-slot="otp-box"]').first().click();
  await page.keyboard.type(generateTotpCode(secret));
  const list = page.getByRole("list", { name: "Recovery codes" });
  await expect(list).toBeVisible();
  const codes = (await list.locator("li").allTextContents()).map((code) => code.trim());
  expect(codes).toHaveLength(10);

  await page.getByLabel("I have saved my recovery codes").check();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Enabled", { exact: true })).toBeVisible();
  // Closing the wizard leaves the one-time recovery-code panel; dismiss it too.
  await page.getByRole("button", { name: "Done" }).last().click();
  await clearTotpLastUsedStep(email);
  return { secret, codes };
}

async function pendingLogin(context: BrowserContext, url: string, email: string): Promise<void> {
  await signInAs(context, url, email);
}

test("B1: a user enables 2FA and saves ten recovery codes", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `totp-setup-${Date.now()}@example.test`;
  await createPlainUser(email, "TOTP Setup User");
  await signInAs(context, url, email);

  const { codes } = await enableTwoFactor(page, email);
  expect(codes.every((code) => /^[A-HJ-NP-Z2-9]{10}$/.test(code))).toBe(true);
  await page.reload();
  await expect(page.getByText("Enabled", { exact: true })).toBeVisible();
});

test("B2: 2FA login rejects a bad TOTP and accepts a current one", async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const url = baseURL ?? "http://localhost:4000";
  const email = `totp-login-${Date.now()}@example.test`;
  await createPlainUser(email, "TOTP Login User");
  const setupContext = await browser.newContext({ baseURL: url });
  try {
    await signInAs(setupContext, url, email);
    const setupPage = await setupContext.newPage();
    const { secret } = await enableTwoFactor(setupPage, email);

    const context = await browser.newContext({ baseURL: url });
    try {
      await pendingLogin(context, url, email);
      const page = await context.newPage();
      await page.goto("/login/2fa");
      await page.getByRole("group", { name: "Authenticator code" }).locator('[data-slot="otp-box"]').first().click();
      await page.keyboard.type("000000");
      await expect(page.locator("#two-factor-error")).toHaveText("That code wasn't valid. Check it and try again.");

      // Replacing six OTP boxes can auto-submit on every keystroke; the test
      // clears the resulting rate limit and starts with a fresh form.
      await clearRateLimits("totp:");
      await page.reload();
      await page.getByRole("group", { name: "Authenticator code" }).locator('[data-slot="otp-box"]').first().click();
      await page.keyboard.type(generateTotpCode(secret));
      // No remembered workspace for a fresh user, so a good code lands on the picker.
      await page.waitForURL(/\/w$/);
      await page
        .getByRole("link", { name: /Demo Engineering/ })
        .first()
        .click();
      await page.waitForURL(/\/w\/demo$/);
      await expect(page.getByRole("heading", { name: "For you" })).toBeVisible();
    } finally {
      await context.close();
    }
  } finally {
    await setupContext.close();
  }
});

test("B3: a recovery code works once and cannot be replayed", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `totp-recovery-${Date.now()}@example.test`;
  await createPlainUser(email, "TOTP Recovery User");
  const setupContext = await browser.newContext({ baseURL: url });
  let codes: string[] = [];
  try {
    await signInAs(setupContext, url, email);
    codes = (await enableTwoFactor(await setupContext.newPage(), email)).codes;
  } finally {
    await setupContext.close();
  }

  const context = await browser.newContext({ baseURL: url });
  try {
    await pendingLogin(context, url, email);
    const page = await context.newPage();
    await page.goto("/login/2fa");
    await page.getByRole("button", { name: "Use a recovery code" }).click();
    await page.getByLabel("Recovery code").fill(codes[0] ?? "");
    await page.getByRole("button", { name: "Verify recovery code" }).click();
    await expect(page.getByText("Recovery code accepted")).toBeVisible();

    const replayContext = await browser.newContext({ baseURL: url });
    try {
      await pendingLogin(replayContext, url, email);
      const replay = await replayContext.request.post(`${url}/api/auth/recovery-code`, {
        data: { code: codes[0] },
        headers: { Origin: url },
      });
      expect(replay.status()).toBe(400);
    } finally {
      await replayContext.close();
    }
  } finally {
    await context.close();
  }
});

test("B4: a pending MFA session cannot open workspace or admin pages", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `totp-pending-${Date.now()}@example.test`;
  await createPlainUser(email, "TOTP Pending User");
  const setupContext = await context.browser()?.newContext({ baseURL: url });
  if (!setupContext) throw new Error("No browser context");
  try {
    await signInAs(setupContext, url, email);
    await enableTwoFactor(await setupContext.newPage(), email);
  } finally {
    await setupContext.close();
  }

  await pendingLogin(context, url, email);
  for (const route of ["/w/demo", "/w/demo/p/DEMO/board", "/admin", "/admin/users"]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("B5: regenerating invalidates old codes and disabling requires a fresh TOTP", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `totp-manage-${Date.now()}@example.test`;
  await createPlainUser(email, "TOTP Manage User");
  const context = await browser.newContext({ baseURL: url });
  try {
    await signInAs(context, url, email);
    const page = await context.newPage();
    const { secret, codes } = await enableTwoFactor(page, email);

    await clearTotpLastUsedStep(email);
    await page.getByRole("button", { name: "Regenerate recovery codes" }).click();
    await page.getByRole("group", { name: "Current authenticator code" }).locator('[data-slot="otp-box"]').first().click();
    await page.keyboard.type(generateTotpCode(secret));
    await expect(page.getByText("Your new recovery codes")).toBeVisible();
    const fresh = await page.getByRole("list", { name: "Recovery codes" }).locator("li").allTextContents();
    expect(fresh.map((code) => code.trim())).not.toContain(codes[0]);

    await page.getByRole("button", { name: "Done" }).last().click();
    await clearTotpLastUsedStep(email);
    await page.getByRole("button", { name: "Disable", exact: true }).click();
    await page.getByRole("group", { name: "Current authenticator code" }).locator('[data-slot="otp-box"]').first().click();
    await page.keyboard.type("000000");
    await expect(page.locator("#security-code-error")).toContainText(/valid/i);
    await page.getByRole("group", { name: "Current authenticator code" }).locator('[data-slot="otp-box"]').first().click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type(generateTotpCode(secret));
    await expect(page.getByText("Off", { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});
