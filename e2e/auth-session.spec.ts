import { expect, test } from "playwright/test";
import { clearRateLimits, createAdminWithoutTotp, createPlainUser, insertLoginCode, insertMagicToken } from "./fixtures";
import { gotoReady, signIn } from "./helpers";

const BAD = "That code is not valid or has expired.";

async function verify(context: import("playwright/test").BrowserContext, baseURL: string, email: string, code: string) {
  await clearRateLimits("verify:ip:");
  return context.request.post(`${baseURL}/api/auth/verify-code`, {
    data: { email, code },
    headers: { Origin: baseURL },
  });
}

test("A3: a wrong code shows an error, locks after five attempts and creates no session", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `wrong-code-${Date.now()}@example.test`;
  await createPlainUser(email, "Wrong Code User");
  await insertLoginCode(email, { code: "123456" });

  await gotoReady(page, `/login/code?email=${encodeURIComponent(email)}`);
  const boxes = page.locator('[data-slot="otp-box"]');
  await boxes.first().click();
  await page.keyboard.type("999999");
  await expect(page.locator("#login-code-error")).toHaveText(BAD);
  expect((await context.cookies()).find((cookie) => cookie.name === "__Host-session")).toBeUndefined();

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await verify(context, url, email, "999999");
    expect(response.status()).toBe(400);
  }
  // The fifth failure kills the code: even the correct code is now refused.
  expect((await verify(context, url, email, "123456")).status()).toBe(400);
  expect((await context.cookies()).find((cookie) => cookie.name === "__Host-session")).toBeUndefined();
});

test("A4: an expired login code is rejected", async ({ context, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `expired-code-${Date.now()}@example.test`;
  await insertLoginCode(email, { expiresInMinutes: -1 });
  const response = await verify(context, url, email, "424242");
  expect(response.status()).toBe(400);
  expect(((await response.json()) as { error: { message: string } }).error.message).toBe(BAD);
});

test("A5: resend invalidates the old code and the button shows its cooldown", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `resend-code-${Date.now()}@example.test`;
  await createPlainUser(email, "Resend User");
  // Backdate the fixture so the 60-second resend cooldown has elapsed.
  await insertLoginCode(email, { code: "111111", ageMinutes: 2 });

  const resend = await context.request.post(`${url}/api/auth/resend`, { data: { email }, headers: { Origin: url } });
  expect(resend.ok()).toBe(true);
  expect((await verify(context, url, email, "111111")).status()).toBe(400);

  await gotoReady(page, `/login/code?email=${encodeURIComponent(email)}`);
  const button = page.locator('[data-slot="resend-button"]');
  await expect(button).toBeDisabled();
  await expect(button).toContainText(/Resend code in \d+s/);
});

test("A6: a magic link signs in once and cannot be reused", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const token = await insertMagicToken("owner@example.test");

  await clearRateLimits("verify:ip:");
  await gotoReady(page, `/auth/magic/${token}`);
  // The landing may be the workspace root or a remembered project; accept both so
  // the assertion does not depend on other specs having added memberships. Check the
  // URL itself - waitForURL would also wait for the page's `load` event, which streams.
  // The landing may be the workspace root or a remembered project; the rail tile
  // names the workspace either way (it has no visible text).
  await expect(page).toHaveURL(/\/w(\/demo)?(\/p\/[A-Z0-9-]+)?$/, { timeout: 15_000 });
  await expect(page.getByRole("link", { name: "Demo Workspace" }).first()).toBeVisible();

  const fresh = await context.browser()?.newContext({ baseURL: url });
  try {
    if (!fresh) throw new Error("No browser context");
    await clearRateLimits("verify:ip:");
    // A bare GET never consumes the token; it only forwards to the confirmation page.
    const response = await fresh.request.get(`${url}/api/auth/magic?token=${token}`, { maxRedirects: 0 });
    expect([302, 307]).toContain(response.status());
    expect(response.headers().location).toBe(new URL(`/auth/magic/${encodeURIComponent(token)}`, url).toString());
    // The token is single use: exchanging it again fails.
    const reused = await fresh.request.post(`${url}/api/auth/magic`, { data: { token }, headers: { Origin: url } });
    expect(reused.status()).toBe(401);
  } finally {
    await fresh?.close();
  }
});

test("A7: logout clears the session cookie and protected pages redirect to /login", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  await signIn(context, url);

  const cookie = (await context.cookies()).find((item) => item.name === "__Host-session");
  // A10: the __Host- prefix requires Secure + Path=/ with no Domain attribute.
  expect(cookie).toMatchObject({ name: "__Host-session", httpOnly: true, secure: true, sameSite: "Lax", path: "/" });
  expect(cookie?.domain).toBe("localhost");

  await gotoReady(page, "/w/demo");
  await expect(page.getByRole("heading", { name: "For you" })).toBeVisible();
  // Use a real browser fetch so the cookie jar is updated by Set-Cookie.
  const status = await page.evaluate(async (origin) => {
    const result = await fetch(`${origin}/api/auth/logout`, { method: "POST", headers: { Origin: origin } });
    return result.status;
  }, url);
  expect(status).toBe(200);
  expect((await context.cookies()).find((item) => item.name === "__Host-session")).toBeUndefined();

  await gotoReady(page, "/w/demo");
  await expect(page).toHaveURL(/\/login(\?|$)/);
  await gotoReady(page, "/admin");
  await expect(page).toHaveURL(/\/login(\?|$)/);
});

test("A8: login-code requests return a friendly 429 after the hourly limit", async ({ context, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `rate-limit-${Date.now()}@example.test`;
  await clearRateLimits("login:");
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const response = await context.request.post(`${url}/api/auth/login-code`, {
      data: { email },
      headers: { Origin: url },
    });
    if (attempt === 6) {
      expect(response.status()).toBe(429);
      expect(((await response.json()) as { error: { message: string } }).error.message).toBe("Too many attempts, try again later");
    } else {
      expect(response.status()).toBe(200);
    }
  }
});

test("B6: a system admin without 2FA can finish login by code or magic link", async ({ context, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `no-totp-admin-${Date.now()}@example.test`;
  await createAdminWithoutTotp(email);
  await insertLoginCode(email);

  const code = await verify(context, url, email, "424242");
  expect(code.status()).toBe(200);
  expect(await code.json()).toMatchObject({ ok: true, mfaRequired: false });
  expect((await context.cookies()).find((item) => item.name === "__Host-session")).toBeTruthy();

  await context.clearCookies();
  const token = await insertMagicToken(email);
  await clearRateLimits("verify:ip:");
  const magic = await context.request.post(`${url}/api/auth/magic`, { data: { token }, headers: { Origin: url } });
  expect(magic.status()).toBe(200);
  expect(await magic.json()).toMatchObject({ ok: true, data: { mfaPending: false, homePath: "/admin" } });
  expect((await context.cookies()).find((item) => item.name === "__Host-session")).toBeTruthy();
});

test("B7: admin pages offer no workspace search/create actions and show no error toast", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `shell-admin-${Date.now()}@example.test`;
  await createAdminWithoutTotp(email);
  await insertLoginCode(email);
  const signedIn = await verify(context, url, email, "424242");
  expect(signedIn.status()).toBe(200);

  await gotoReady(page, "/admin/workspaces");
  // The slug-less admin shell has no workspace context: no search/create buttons.
  await expect(page.getByRole("button", { name: /Create/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Search or jump/ })).toHaveCount(0);
  // ⌘K must not open a palette that fires a doomed workspace search.
  await page.keyboard.press("Control+k");
  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Invalid input")).toHaveCount(0);
});

test("K7: a forged X-Forwarded-For cannot open a fresh rate-limit bucket", async ({ context, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `spoofed-ip-${Date.now()}@example.test`;
  await clearRateLimits("verify:ip:");

  // Every request carries a different fake client IP. The app is not behind
  // TRUST_PROXY locally, so all eleven must still share one 10-request bucket.
  for (let attempt = 1; attempt <= 11; attempt += 1) {
    const response = await context.request.post(`${url}/api/auth/verify-code`, {
      data: { email, code: "999999" },
      headers: { Origin: url, "x-forwarded-for": `203.0.113.${attempt + 10}` },
    });
    if (attempt === 11) {
      expect(response.status()).toBe(429);
      expect(((await response.json()) as { error: { message: string } }).error.message).toBe("Too many attempts, try again later");
    } else {
      expect(response.status()).toBe(400);
    }
  }
});
