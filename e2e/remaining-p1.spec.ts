import { expect, test } from "playwright/test";
import { addMember, clearRateLimits, createSingleOwnerWorkspace, insertInvite, setUserDeactivated, sprintNameForTicket } from "./fixtures";
import { clearActiveSprints, createTicketWithKeyboard, signIn, signInAs } from "./helpers";
import { loginCodeFrom, waitForMessage } from "./mailpit";

test("A9: a signed-out visit redirects to sign-in and returns to the target", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  for (const [path, next] of [
    ["/w/demo", "/w/demo"],
    ["/admin", "/admin"],
    ["/account/profile", "/account/profile"],
  ] as const) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(next).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  }

  await clearRateLimits("login:");
  await clearRateLimits("verify:ip:");
  await page.goto("/w/demo");
  await page.getByLabel("Email").fill("owner@example.test");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/login\/code/);
  const since = Date.now() - 1000;
  const code = loginCodeFrom(await waitForMessage("owner@example.test", "Your sign-in code", since));
  expect(code).toBeTruthy();
  await page.locator('[data-slot="otp-box"]').first().click();
  await page.keyboard.type(code as string);
  await page.waitForURL(`${url}/w/demo`);
  await expect(page.getByRole("heading", { name: "For you" })).toBeVisible();
  expect((await context.cookies()).find((cookie) => cookie.name === "__Host-session")).toBeTruthy();
});

test("C6: an existing user accepts an invite to a second workspace", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const slug = `second-ws-${Date.now()}`;
  await createSingleOwnerWorkspace(slug, "owner@example.test");
  const token = await insertInvite(slug, { email: "member@example.test" });

  await signInAs(context, url, "member@example.test");
  await page.goto(`/invite/${token}`);
  await expect(page.getByRole("heading", { name: "Join Single Owner Workspace" })).toBeVisible();
  const nameField = page.getByLabel("Your name");
  if (await nameField.isVisible().catch(() => false)) await nameField.fill("Demo Member");
  await page.getByRole("button", { name: "Join workspace" }).click();
  await page.waitForURL(/\/w$/);
  await expect(page.getByRole("link", { name: /Demo Engineering/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Single Owner Workspace/ }).first()).toBeVisible();
});

test("C8: inviting an existing member or a deactivated account explains the state", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const existing = await insertInvite("demo", { email: "member@example.test" });
  const context = await browser.newContext({ baseURL: url });
  try {
    const page = await context.newPage();
    await page.goto(`/invite/${existing}`);
    // An existing account is recognised up front: the page asks you to sign in
    // as that account first instead of offering the name form.
    await expect(page.getByText(/already exists\. Sign in as that account/)).toBeVisible();
    await signInAs(context, url, "member@example.test");
    await page.goto(`/invite/${existing}`);
    await page.getByRole("button", { name: "Join workspace" }).click();
    // Errors without a field mapping render in the form-level alert.
    await expect(page.locator('form p[role="alert"]')).toContainText("Already a member of this workspace");

    const deactivatedEmail = `inactive-${Date.now()}@example.test`;
    await addMember(deactivatedEmail, "Inactive Person", "demo", "member");
    await setUserDeactivated(deactivatedEmail, true);
    try {
      const token = await insertInvite("demo", { email: deactivatedEmail });
      await page.goto(`/invite/${token}`);
      await expect(page.getByText(/deactivated|already exists/i).first()).toBeVisible();
      const join = page.getByRole("button", { name: "Join workspace" });
      if (await join.isVisible().catch(() => false)) {
        await join.click();
        await expect(page.locator('form p[role="alert"]')).toContainText(/deactivated/i);
      }
    } finally {
      await setUserDeactivated(deactivatedEmail, false);
    }
  } finally {
    await context.close();
  }
});

test("F5/F6: completing a sprint can move work to a new sprint, and the report renders", async ({ context, page, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
  await clearActiveSprints();
  try {
    const stamp = Date.now();
    const name = `Options ${stamp}`;
    await page.goto("/w/demo/p/DEMO/sprints");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Create sprint" }).first().click();
    const createDialog = page.getByRole("dialog");
    await createDialog.getByLabel("Name").fill(name);
    await createDialog.getByRole("button", { name: "Create sprint" }).click();
    await expect(createDialog).toBeHidden();
    const row = page.getByRole("row").filter({ hasText: name });
    await row.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page.getByText(`${name} started`)).toBeVisible();

    await page.getByRole("button", { name: "Create", exact: true }).click();
    await page.getByRole("menuitem", { name: /^Ticket/ }).click();
    const ticketDialog = page.getByRole("dialog", { name: /New ticket in/ });
    const summary = `Unfinished ${stamp}`;
    await ticketDialog.getByLabel("Summary").fill(summary);
    await ticketDialog.getByRole("button", { name: /Sprint: none/i }).click();
    await page.getByRole("menuitemradio", { name }).click();
    await ticketDialog.getByRole("button", { name: "Create ticket" }).click();
    await expect(ticketDialog).toBeHidden();
    const key = /DEMO-\d+/.exec((await page.getByText(/DEMO-\d+ created/).textContent()) ?? "")?.[0] ?? "";
    expect(key).toMatch(/^DEMO-\d+$/);

    await page.goto("/w/demo/p/DEMO/board");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Complete sprint" }).click();
    const completeDialog = page.getByRole("dialog");
    await completeDialog.getByLabel("Move incomplete tickets to").click();
    await page.getByRole("option", { name: "New sprint" }).click();
    const nextName = `Rollover ${stamp}`;
    await completeDialog.getByLabel("New sprint name").fill(nextName);
    await completeDialog.getByRole("button", { name: "Complete sprint" }).click();
    await expect(page.getByText(new RegExp(`${name} completed`))).toBeVisible();

    await page.goto("/w/demo/p/DEMO/sprints");
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("row").filter({ hasText: nextName })).toContainText("To do");
    await expect.poll(() => sprintNameForTicket(key)).toBe(nextName);

    const completedRow = page.getByRole("row").filter({ hasText: name });
    await completedRow.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Report" }).click();
    await page.waitForLoadState("networkidle");
    for (const text of ["Committed points", "Completed tickets", "Not completed", "Burndown", "Scope changes"]) {
      await expect(page.getByText(text).first()).toBeVisible();
    }
  } finally {
    await clearActiveSprints();
  }
});

test("J2: system pages render and offer a way back", async ({ page }) => {
  await page.goto("/no-access");
  await expect(page.getByRole("heading", { name: "No workspace access" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign out" })).toBeVisible();

  await page.goto("/maintenance");
  await expect(page.getByRole("heading", { name: "We'll be back soon" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("503");
  await expect(page.getByRole("link", { name: "Try the app again" })).toBeVisible();

  await page.goto("/500");
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Try again|Retry/i })).toBeVisible();

  await page.goto("/this-route-does-not-exist");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Home" })).toBeVisible();
});

test.describe("J4: phone viewport", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("sign in, create an ticket, open the board and search", async ({ context, page, baseURL }) => {
    await signIn(context, baseURL ?? "http://localhost:4000");
    const summary = `Phone ${Date.now()}`;
    const key = await createTicketWithKeyboard(page, summary);

    await page.goto("/w/demo/p/DEMO/board");
    await page.waitForLoadState("networkidle");
    await expect(page.locator('[data-slot="board-column"]').first()).toBeVisible();

    await page.goto(`/w/demo/search?q=${encodeURIComponent(summary)}`);
    await expect(page.getByLabel("Search query")).toHaveValue(summary);
    await expect(page.getByText(summary).first()).toBeVisible();
    expect(key).toMatch(/^DEMO-\d+$/);
  });
});
