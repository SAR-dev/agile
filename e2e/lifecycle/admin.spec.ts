import { type Browser, type BrowserContext, expect, test } from "playwright/test";
import {
  clearRateLimits,
  countAdminAudit,
  createApiTokenForUser,
  createPlainUser,
  enableTotpForUser,
  insertLoginCode,
  insertMagicToken,
  setAnnouncementEndsAt,
} from "../fixtures";
import { createSystemAdmin, createWorkspaceWithoutMembership, gotoReady, signIn, signInAs, signInAsAdmin } from "../helpers";

const ADMIN_PATHS = ["/admin", "/admin/users", "/admin/workspaces", "/admin/activity", "/admin/health", "/admin/announcements"];

async function adminSession(browser: Browser, url: string): Promise<{ context: BrowserContext; email: string }> {
  const email = `lifecycle-admin-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.test`;
  const secret = await createSystemAdmin(email);
  const context = await browser.newContext({ baseURL: url });
  await signInAsAdmin(context, url, email, secret);
  return { context, email };
}

async function searchUser(page: import("playwright/test").Page, email: string) {
  await gotoReady(page, "/admin/users");
  await page.getByLabel("Search users").fill(email);
  await page.getByRole("main").getByRole("button", { name: "Search", exact: true }).click();
  const row = page.locator(`[data-user-email="${email}"]`);
  await expect(row).toBeVisible();
  return row;
}

test("I2: non-admins get 404 on every admin route and promotion has no HTTP path", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const member = await browser.newContext({ baseURL: url });
  try {
    await signInAs(member, url, "member@example.test");
    const page = await member.newPage();
    for (const route of ADMIN_PATHS) {
      const response = await gotoReady(page, route);
      // With PPR the not-found UI can stream inside a 200 shell; dev returns 404.
      expect([200, 404], `${route} returned ${response?.status()}`).toContain(response?.status());
      await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    }
    expect((await member.request.post(`${url}/api/admin/promote`)).status()).toBe(404);
  } finally {
    await member.close();
  }
  const anonymous = await browser.newContext({ baseURL: url });
  try {
    const response = await anonymous.request.get("/admin", { maxRedirects: 0 });
    expect([302, 307]).toContain(response.status());
    expect(response.headers().location).toMatch(/\/login(\?|$)/);
  } finally {
    await anonymous.close();
  }
});

test("I3: deactivating a user revokes sessions and blocks login; reactivating restores it", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `deactivate-${Date.now()}@example.test`;
  await createPlainUser(email, "Deactivate Target");
  const target = await browser.newContext({ baseURL: url });
  try {
    await signInAs(target, url, email);
    const targetPage = await target.newPage();
    await targetPage.goto("/w/demo");
    await expect(targetPage.getByRole("heading", { name: "For you" })).toBeVisible();

    const { context: adminContext } = await adminSession(browser, url);
    try {
      const adminPage = await adminContext.newPage();
      const row = await searchUser(adminPage, email);
      await row.getByRole("button", { name: "Deactivate", exact: true }).click();
      await adminPage.getByRole("alertdialog").getByRole("button", { name: "Deactivate" }).click();
      await expect(row.getByText("Deactivated")).toBeVisible();

      await targetPage.goto("/w/demo");
      await expect(targetPage).toHaveURL(/\/login$/);

      await adminPage.goto("/admin");
      await expect(adminPage.getByRole("heading", { name: "Recent admin activity" })).toBeVisible();
      await expect(adminPage.getByText("Deactivated a user").first()).toBeVisible();

      await adminPage.goto("/admin/users");
      const reactivated = await searchUser(adminPage, email);
      await reactivated.getByRole("button", { name: "Reactivate", exact: true }).click();
      await expect(reactivated.getByText("Active")).toBeVisible();
    } finally {
      await adminContext.close();
    }

    const fresh = await browser.newContext({ baseURL: url });
    try {
      await signInAs(fresh, url, email);
      const page = await fresh.newPage();
      await gotoReady(page, "/w/demo");
      await expect(page.getByRole("heading", { name: "For you" })).toBeVisible();
    } finally {
      await fresh.close();
    }
  } finally {
    await target.close();
  }
});

test("I4: an admin can revoke another user's sessions", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `revoke-sessions-${Date.now()}@example.test`;
  await createPlainUser(email, "Session Target");
  const target = await browser.newContext({ baseURL: url });
  try {
    await signInAs(target, url, email);
    const targetPage = await target.newPage();
    await targetPage.goto("/w/demo");
    await expect(targetPage.getByRole("heading", { name: "For you" })).toBeVisible();

    const { context: adminContext } = await adminSession(browser, url);
    try {
      const page = await adminContext.newPage();
      const row = await searchUser(page, email);
      await row.getByRole("button", { name: /More actions for/ }).click();
      await page.getByRole("menuitem", { name: "Revoke sessions" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Revoke sessions" }).click();
      await expect(page.getByText(/Signed .* out everywhere/).first()).toBeVisible();
    } finally {
      await adminContext.close();
    }

    await targetPage.goto("/w/demo");
    await expect(targetPage).toHaveURL(/\/login$/);
  } finally {
    await target.close();
  }
});

test("I5: resetting 2FA lets the user sign in with only an email code", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const targetEmail = `reset-2fa-${Date.now()}@example.test`;
  await createPlainUser(targetEmail, "Reset 2FA Target");
  await enableTotpForUser(targetEmail);
  const { context: adminContext } = await adminSession(browser, url);
  try {
    const page = await adminContext.newPage();
    const row = await searchUser(page, targetEmail);
    await expect(row.getByText("On", { exact: true })).toBeVisible();
    await row.getByRole("button", { name: /More actions for/ }).click();
    await page.getByRole("menuitem", { name: "Reset 2FA" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Reset 2FA" }).click();
    await expect(row.getByText("Off", { exact: true })).toBeVisible();
  } finally {
    await adminContext.close();
  }

  const fresh = await browser.newContext({ baseURL: url });
  try {
    await signInAs(fresh, url, targetEmail);
    const page = await fresh.newPage();
    await gotoReady(page, "/w/demo");
    await expect(page).not.toHaveURL(/\/login\/2fa/);
    await expect(page.getByRole("heading", { name: "For you" })).toBeVisible();
  } finally {
    await fresh.close();
  }
});

test("I9: announcements are signed-in only and respect deactivation and end time", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const message = `Admin notice ${Date.now()}`;
  const { context: adminContext } = await adminSession(browser, url);
  try {
    const page = await adminContext.newPage();
    await gotoReady(page, "/admin/announcements");
    await page.getByLabel("Announcement message").fill(message);
    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByRole("table").getByText(message)).toBeVisible();

    const signedIn = await browser.newContext({ baseURL: url });
    try {
      await signIn(signedIn, url);
      const appPage = await signedIn.newPage();
      await appPage.goto("/w/demo");
      await expect(appPage.getByRole("status").filter({ hasText: message })).toBeVisible();

      // Signing out is a client-side move that keeps the root layout mounted:
      // the strip must still disappear from the sign-in page.
      await appPage
        .getByRole("button", { name: /^Account: / })
        .first()
        .click();
      await appPage.getByRole("menuitem", { name: "Log out" }).click();
      await appPage.waitForURL(/\/login$/, { timeout: 15_000 });
      await expect(appPage.getByRole("status").filter({ hasText: message })).toHaveCount(0);
    } finally {
      await signedIn.close();
    }

    const signedOut = await browser.newContext({ baseURL: url });
    try {
      const outPage = await signedOut.newPage();
      await outPage.goto("/w/demo");
      await expect(outPage.getByRole("status").filter({ hasText: message })).toHaveCount(0);
    } finally {
      await signedOut.close();
    }

    await setAnnouncementEndsAt(message, true);
    const signedInAgain = await browser.newContext({ baseURL: url });
    try {
      await signIn(signedInAgain, url);
      const expiredPage = await signedInAgain.newPage();
      await expiredPage.goto("/w/demo");
      await expect(expiredPage.getByRole("status").filter({ hasText: message })).toHaveCount(0);
    } finally {
      await signedInAgain.close();
    }

    await setAnnouncementEndsAt(message, false);
    await gotoReady(page, "/admin/announcements");
    const row = page.getByRole("table").getByRole("row").filter({ hasText: message });
    await row.getByRole("button", { name: "Deactivate", exact: true }).click();
    await expect(row.getByText("Inactive")).toBeVisible();
  } finally {
    await adminContext.close();
  }
});

test("I11/I12: a system admin without membership cannot open a workspace and leaves no access audit", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const slug = `audit-${Date.now()}`;
  await createWorkspaceWithoutMembership(slug);
  const { context: adminContext } = await adminSession(browser, url);
  try {
    const page = await adminContext.newPage();
    for (let i = 0; i < 2; i += 1) {
      const response = await gotoReady(page, `/w/${slug}`);
      expect([200, 404], `/w/${slug} returned ${response?.status()}`).toContain(response?.status());
      await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    }
    expect(await countAdminAudit("workspace:view", slug)).toBe(0);
    await gotoReady(page, "/admin");
    await expect(page.getByRole("heading", { name: "Recent admin activity" })).toBeVisible();
    await expect(page.getByText("Opened a workspace")).toHaveCount(0);
  } finally {
    await adminContext.close();
  }
});

test("I13: the admin UI has no promotion path", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const { context } = await adminSession(browser, url);
  try {
    const page = await context.newPage();
    await gotoReady(page, "/admin/users");
    await expect(page.getByRole("button", { name: /promote/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /demote/i })).toHaveCount(0);
    expect((await context.request.post(`${url}/api/admin/promote`)).status()).toBe(404);
  } finally {
    await context.close();
  }
});

test("I14: a system admin can create a workspace from the UI and the setup link is emailed", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const { context } = await adminSession(browser, url);
  try {
    const page = await context.newPage();
    await gotoReady(page, "/admin/workspaces");
    const name = `UI Workspace ${Date.now()}`;
    const ownerEmail = `ui-owner-${Date.now()}@example.test`;

    await page.getByRole("button", { name: /New workspace/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Workspace name").fill(name);
    await dialog.getByLabel("Owner email").fill(ownerEmail);
    await dialog.getByLabel("Owner name").fill("UI Owner");
    await dialog.getByRole("button", { name: "Create workspace" }).click();

    // The one-time setup link goes out by email only: it is never rendered in the admin UI.
    await expect(dialog.getByText("The owner received a one-time setup link by email. It expires in 7 days.")).toBeVisible();
    await expect(dialog.getByText(/Workspace slug:/)).toBeVisible();
    await expect(dialog.locator('input[value*="/invite/"]')).toHaveCount(0);
    const mail = await fetch(`${process.env.MAILPIT_URL ?? "http://127.0.0.1:11125"}/api/v1/messages?limit=20`);
    expect(mail.ok, `Mailpit API returned ${mail.status}`).toBe(true);
    const messages = (await mail.json()) as { messages: Array<{ To: Array<{ Address: string }>; Subject: string }> };
    expect(messages.messages.some((m) => m.To.some((to) => to.Address === ownerEmail) && m.Subject.includes("Invitation to"))).toBe(true);
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toBeHidden();
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    await expect(page.locator(`[data-workspace-slug="${slug}"]`)).toBeVisible();
  } finally {
    await context.close();
  }
});

test("I3b: a deactivated user cannot sign in by code or magic link and their API token dies until reactivated", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const url = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  const email = `login-blocked-${stamp}@example.test`;
  await createPlainUser(email, "Login Blocked Target");

  // Seed an API token owned by the target (tokens are owner-managed in the
  // UI, so a plain member cannot mint one through the browser); it works
  // while the account is active.
  const target = await browser.newContext({ baseURL: url });
  const { context: adminContext } = await adminSession(browser, url);
  try {
    const plainToken = await createApiTokenForUser(email, `e2e-deactivated-${stamp}`);
    const before = await target.request.get(`${url}/api/v1/workspaces/demo/projects`, {
      headers: { Authorization: `Bearer ${plainToken}` },
    });
    expect(before.status()).toBe(200);

    const adminPage = await adminContext.newPage();
    const row = await searchUser(adminPage, email);
    await row.getByRole("button", { name: "Deactivate", exact: true }).click();
    await adminPage.getByRole("alertdialog").getByRole("button", { name: "Deactivate" }).click();
    await expect(row.getByText("Deactivated")).toBeVisible();

    // Email-code sign-in is refused (no user found) and sets no session cookie.
    // A fresh context is required: the target context still holds its old cookie.
    const attempt = await browser.newContext({ baseURL: url });
    try {
      await clearRateLimits("verify:");
      await insertLoginCode(email);
      const codeAttempt = await attempt.request.post(`${url}/api/auth/verify-code`, {
        data: { email, code: "424242" },
        headers: { Origin: url },
        maxRedirects: 0,
      });
      expect(codeAttempt.ok()).toBe(false);
      const cookies = await attempt.cookies();
      expect(cookies.some((cookie) => cookie.name.includes("session"))).toBe(false);

      // Magic-link sign-in does not land in the workspace either.
      const magicToken = await insertMagicToken(email);
      const magic = await attempt.request.get(`${url}/api/auth/magic?token=${magicToken}`, { maxRedirects: 0 });
      expect(magic.headers().location ?? "").not.toMatch(/\/w\//);
    } finally {
      await attempt.close();
    }

    // The API token stops working while deactivated.
    const after = await target.request.get(`${url}/api/v1/workspaces/demo/projects`, {
      headers: { Authorization: `Bearer ${plainToken}` },
    });
    expect([401, 404]).toContain(after.status());

    // Reactivation restores code sign-in.
    const again = await searchUser(adminPage, email);
    await again.getByRole("button", { name: "Reactivate", exact: true }).click();
    await expect(again.getByText("Active")).toBeVisible();
  } finally {
    await adminContext.close();
    await target.close();
  }

  const fresh = await browser.newContext({ baseURL: url });
  try {
    await signInAs(fresh, url, email);
    const page = await fresh.newPage();
    await page.goto("/w/demo");
    await expect(page.getByRole("heading", { name: "For you" })).toBeVisible();
  } finally {
    await fresh.close();
  }
});
