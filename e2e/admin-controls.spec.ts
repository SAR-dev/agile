import { expect, test } from "playwright/test";
import { createForeignMember, createSystemAdmin, createWorkspaceWithoutMembership, signInAs, signInAsAdmin } from "./helpers";

/** Admin-only surfaces added for instance management. */
test.beforeEach(async ({ context, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `admin-controls-${Date.now()}@example.test`;
  const secret = await createSystemAdmin(email);
  await signInAsAdmin(context, url, email, secret);
});

test("opens every admin section", async ({ page }) => {
  for (const [path, heading] of [
    ["/admin", "System admin"],
    ["/admin/users", "Users"],
    ["/admin/workspaces", "Workspaces"],
    ["/admin/activity", "Activity"],
    ["/admin/health", "System health"],
    ["/admin/announcements", "Announcements"],
  ]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
  }
});

test("shows usage aggregates on the activity page", async ({ page }) => {
  await page.goto("/admin/activity");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Activity", level: 1 })).toBeVisible();
  await expect(page.getByText("Active users (30 days)")).toBeVisible();
  await expect(page.getByText("Sign-ins (30 days)")).toBeVisible();
  for (const heading of [
    /Dormant accounts/,
    /Recent active sessions/,
    /Wiki popularity/,
    /Content activity/,
    /Storage by workspace/,
    /Stale API tokens/,
  ]) {
    await expect(page.getByRole("heading", { name: heading, level: 2 })).toBeVisible();
  }
});

test("publishes an announcement shown in the app shell", async ({ page }) => {
  const message = `Maintenance at ${Date.now()} UTC`;
  await page.goto("/admin/announcements");
  await page.getByLabel("Announcement message").fill(message);
  await page.getByRole("button", { name: "Publish" }).click();
  // The textarea keeps the message after publishing, so assert the saved row in history.
  await expect(page.getByRole("table").getByText(message)).toBeVisible();

  await page.goto("/w/demo");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("status").filter({ hasText: message })).toBeVisible();
});

test("archives a workspace so members lose access and admins can restore it", async ({ page, browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const slug = `archive-${Date.now()}`;
  await createWorkspaceWithoutMembership(slug);

  await page.goto("/admin/workspaces");
  await page.waitForLoadState("networkidle");
  const row = page.locator(`[data-workspace-slug="${slug}"]`);
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Archive", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Archive workspace" }).click();
  await expect(row.getByText("Archived")).toBeVisible();

  const memberContext = await browser.newContext({ baseURL: url });
  await signInAs(memberContext, url, "member@example.test");
  const memberPage = await memberContext.newPage();
  await memberPage.goto(`/w/${slug}`);
  await expect(memberPage.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await memberContext.close();

  await row.getByRole("button", { name: "Restore" }).click();
  await expect(row.getByText("Archived")).toHaveCount(0);
});

test("deactivates and reactivates a user", async ({ page }) => {
  const email = `support-${Date.now()}@example.test`;
  await createForeignMember(email);

  await page.goto("/admin/users");
  await page.getByLabel("Search users").fill(email);
  await page.getByRole("main").getByRole("button", { name: "Search", exact: true }).click();
  await page.waitForLoadState("networkidle");
  const row = page.locator(`[data-user-email="${email}"]`);
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Deactivate" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(row.getByText("Deactivated")).toBeVisible();
  await row.getByRole("button", { name: "Reactivate" }).click();
  await expect(row.getByText("Deactivated")).toHaveCount(0);
});

test("sets and clears a user's title, and the profile title is read-only", async ({ page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `title-target-${Date.now()}@example.test`;
  await createForeignMember(email);

  await page.goto("/admin/users");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Search users").fill(email);
  await page.getByRole("main").getByRole("button", { name: "Search", exact: true }).click();
  const row = page.locator(`[data-user-email="${email}"]`);
  await expect(row).toBeVisible();

  // Set a title.
  await row.getByRole("button", { name: /more actions/i }).click();
  await page.getByRole("menuitem", { name: "Set title" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Staff engineer");
  await dialog.getByRole("button", { name: "Save title" }).click();
  await expect(row.getByText("Staff engineer")).toBeVisible();

  // Clear it again.
  await row.getByRole("button", { name: /more actions/i }).click();
  await page.getByRole("menuitem", { name: "Set title" }).click();
  await dialog.getByLabel("Title").fill("");
  await dialog.getByRole("button", { name: "Save title" }).click();
  await expect(row.getByText("Staff engineer")).toHaveCount(0);

  // On the profile the title is shown but cannot be edited.
  await page.goto("/account/profile");
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Title")).toBeDisabled();
  await expect(page.getByText("Your title is set by a system admin.")).toBeVisible();
  void url;
});
