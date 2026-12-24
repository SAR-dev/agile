import { type BrowserContext, expect, test } from "playwright/test";
import { addMember, createSingleOwnerWorkspace, setEmailDigest } from "./fixtures";
import { createSystemAdmin, createTicketWithKeyboard, signIn, signInAs, signInAsAdmin } from "./helpers";
import { findMessage } from "./mailpit";

async function namedUser(browser: import("playwright/test").Browser, baseURL: string, prefix: string) {
  const email = `${prefix}-${Date.now()}@example.test`;
  const name = `${prefix} ${Date.now()}`;
  await addMember(email, name, "demo", "member");
  await setEmailDigest(email, "off");
  const context = await browser.newContext({ baseURL });
  await signInAs(context, baseURL, email);
  return { context, email, name };
}

test("H4: muting email for mentions keeps the in-app notification but sends no mail", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const recipient = await namedUser(browser, url, "mute-recipient");
  try {
    const page = await recipient.context.newPage();
    await page.goto("/account/notifications");
    const emailBox = page.getByRole("checkbox", { name: "Mentions email" });
    await expect(emailBox).toBeChecked();
    const saved = page.waitForResponse(
      (response) => response.request().method() === "POST" && response.url().includes("/account/notifications"),
    );
    await emailBox.uncheck();
    await saved;
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    // Cache-busting navigation: the profile/notifications pages are PPR segments.
    await page.goto(`/account/notifications?fresh=${Date.now()}`);
    await expect(page.getByRole("checkbox", { name: "Mentions email" })).not.toBeChecked();

    const author = await browser.newContext({ baseURL: url });
    try {
      await signIn(author, url);
      const authorPage = await author.newPage();
      const key = await createTicketWithKeyboard(authorPage, `Muted mention ${Date.now()}`);
      const since = Date.now() - 1000;
      await authorPage.goto(`/w/demo/tickets/${key}`);
      await authorPage.getByLabel("Write a comment").fill(`@${recipient.email} muted check`);
      await authorPage.keyboard.press("Control+Enter");
      await expect(authorPage.getByText(`@${recipient.email} muted check`)).toBeVisible();

      await page.goto(`/w/demo/notifications?fresh=${Date.now()}`);
      await expect(page.getByRole("button", { name: /unread/ })).toHaveAttribute("aria-label", /unread/, { timeout: 15_000 });
      // No email should arrive for the muted channel (worker would deliver within seconds).
      await page.waitForTimeout(4000);
      expect(await findMessage(recipient.email, "mentioned you", since)).toBeNull();
    } finally {
      await author.close();
    }
  } finally {
    await recipient.context.close();
  }
});

test("H6: profile name and timezone persist, avatar input validates type and size", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const user = await namedUser(browser, url, "profile-user");
  try {
    const page = await user.context.newPage();
    await page.goto("/account/profile");
    const renamed = `${user.name} Renamed`;
    await page.getByRole("textbox", { name: "Name" }).fill(renamed);
    await page.getByRole("combobox", { name: "Timezone" }).click();
    await page.getByRole("option", { name: "Europe/Berlin" }).click();
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(page.getByText("Details saved")).toBeVisible();

    await page.reload();
    await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(renamed);
    await expect(page.getByRole("combobox", { name: "Timezone" })).toContainText("Europe/Berlin");

    await page.getByLabel("Choose a profile photo").setInputFiles({
      name: "bad.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from("<svg/>"),
    });
    await expect(page.getByRole("alert").filter({ hasText: "Use a PNG, JPG or WebP image." })).toBeVisible();
    await page.getByLabel("Choose a profile photo").setInputFiles({
      name: "big.png",
      mimeType: "image/png",
      buffer: Buffer.alloc(2 * 1024 * 1024 + 1),
    });
    await expect(page.getByRole("alert").filter({ hasText: "The image must be 2 MB or smaller." })).toBeVisible();
    await page.getByLabel("Choose a profile photo").setInputFiles({
      name: "ok.png",
      mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmjNAAAAABJRU5ErkJggg==", "base64"),
    });
    await expect(page.getByRole("heading", { name: "Crop photo" })).toBeVisible();
    await page.getByRole("button", { name: "Use photo" }).click();
    await expect(page.getByText("Photo updated", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByAltText(`${renamed} profile photo`)).toBeVisible();
    await expect(page.getByRole("button", { name: /Remove/ })).toBeVisible();
  } finally {
    await user.context.close();
  }
});

test("H7: sessions table marks the current device and revoking another session signs it out", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const user = await namedUser(browser, url, "session-user");
  const second: BrowserContext = await browser.newContext({ baseURL: url });
  try {
    await signInAs(second, url, user.email);
    const secondPage = await second.newPage();
    await secondPage.goto("/w/demo");
    await expect(secondPage.getByRole("heading", { name: "For you" })).toBeVisible();

    const page = await user.context.newPage();
    await page.goto("/account/security");
    const table = page.getByRole("table");
    await expect(table.getByRole("row").filter({ hasText: "This device" })).toBeVisible();
    const otherRow = table
      .getByRole("row")
      .filter({ has: page.getByRole("button", { name: /^Revoke session on / }) })
      .first();
    await otherRow.getByRole("button", { name: /^Revoke session on / }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Revoke" }).click();
    await expect(page.getByText("Session revoked")).toBeVisible();
    await expect(table.getByRole("button", { name: /^Revoke session on / })).toHaveCount(0);

    await secondPage.goto("/w/demo");
    await expect(secondPage).toHaveURL(/\/login$/);
  } finally {
    await second.close();
    await user.context.close();
  }
});

test("I8: an admin can set and clear a workspace attachment quota", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const slug = `quota-ui-${Date.now()}`;
  await createSingleOwnerWorkspace(slug, "owner@example.test");
  const email = `quota-admin-${Date.now()}@example.test`;
  const secret = await createSystemAdmin(email);
  const context = await browser.newContext({ baseURL: url });
  try {
    await signInAsAdmin(context, url, email, secret);
    const page = await context.newPage();
    await page.goto("/admin/workspaces");
    const row = page.locator(`[data-workspace-slug="${slug}"]`);
    await expect(row).toBeVisible();

    await row.getByRole("button", { name: /More actions for/ }).click();
    await page.getByRole("menuitem", { name: "Set attachment quota" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Quota in MB").fill("1");
    await dialog.getByRole("button", { name: "Save quota" }).click();
    await expect(row).toContainText(/of 1\.0 MB/);

    await row.getByRole("button", { name: /More actions for/ }).click();
    await page.getByRole("menuitem", { name: "Set attachment quota" }).click();
    await page.getByRole("dialog").getByLabel("Quota in MB").fill("");
    await page.getByRole("button", { name: "Save quota" }).click();
    await expect(row).toContainText("no limit");
  } finally {
    await context.close();
  }
});

test("I10: the health page reports services, records and job queue", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `health-admin-${Date.now()}@example.test`;
  const secret = await createSystemAdmin(email);
  const context = await browser.newContext({ baseURL: url });
  try {
    await signInAsAdmin(context, url, email, secret);
    const page = await context.newPage();
    await page.goto("/admin/health");
    await expect(page.getByRole("heading", { name: "System health", level: 1 })).toBeVisible();
    const services = page.locator('section[aria-labelledby="services-heading"]');
    await expect(services).toContainText("Database");
    await expect(services).toContainText("Operational");
    await expect(services).toContainText("Object storage");
    await expect(services).toContainText("Reachable");
    await expect(page.getByRole("heading", { name: "Records" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Background jobs" })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("H8: leaving a workspace removes it for good", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const slug = `leave-${Date.now().toString().slice(-6)}`;
  const otherEmail = `leave-owner-${Date.now()}@example.test`;
  await addMember(otherEmail, "Leave Owner", "demo", "member");
  await createSingleOwnerWorkspace(slug, otherEmail);

  const user = await namedUser(browser, url, "leave-user");
  try {
    await addMember(user.email, user.name, slug, "member");
    const page = await user.context.newPage();
    await page.goto("/account/workspaces");
    const row = page.getByRole("row").filter({ hasText: slug });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: /More actions/ }).click();
    await page.getByRole("menuitem", { name: "Leave workspace" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Leave workspace" }).click();
    await expect(page.getByText(/You left/)).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: slug })).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole("row").filter({ hasText: slug })).toHaveCount(0);
    await page.goto(`/w/${slug}`);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  } finally {
    await user.context.close();
  }
});
