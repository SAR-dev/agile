import { expect, test } from "playwright/test";
import { signIn } from "./helpers";

/** The flows exercised manually in the browser during the Phase 10 test pass. */
test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("opens the command palette and the shortcut list", async ({ page }) => {
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");

  await page.keyboard.press("Control+k");
  await expect(page.locator('[data-slot="command-input"]')).toBeVisible();
  await page.keyboard.type("DEMO-1");
  await expect(page.getByText("DEMO-1").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-slot="command-input"]')).toHaveCount(0);

  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Search or jump to")).toHaveCount(2);
});

test("creates, edits, comments on and finds an issue", async ({ page }) => {
  const summary = `Browser scenario ${Date.now()}`;
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("c");
  const createDialog = page.getByRole("dialog", { name: /New issue in/ });
  await createDialog.waitFor({ state: "visible" });
  await page.getByLabel("Summary").fill(summary);
  await page.keyboard.press("Enter");
  await createDialog.waitFor({ state: "hidden" });

  const toast = (await page.getByText(/DEMO-\d+ created/).textContent()) ?? "";
  const key = toast.match(/DEMO-\d+/)?.[0];
  expect(key, `no issue key in "${toast}"`).toBeTruthy();
  await page.goto(`/w/demo/issues/${key}`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(summary, { exact: true }).first()).toBeVisible();

  await page
    .getByRole("button", { name: /^Status:/ })
    .first()
    .click();
  await page.getByRole("menuitemradio", { name: "In progress" }).click();
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: /^Status: In progress/ }).first()).toBeVisible();

  const comment = `browser comment ${Date.now()}`;
  await page.getByLabel("Write a comment").fill(comment);
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText(comment)).toBeVisible();
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(comment)).toBeVisible();

  await page.goto(`/w/demo/search?q=${encodeURIComponent(summary)}`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(summary).first()).toBeVisible();
  await page.goto("/w/demo/search?q=DEMO-1");
  await page.waitForLoadState("networkidle");
  expect(page.url()).toContain("/w/demo/issues/DEMO-1");
});

test("publishes an edited wiki page", async ({ page }) => {
  const marker = `wiki browser check ${Date.now()}`;
  await page.goto("/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071/edit");
  await page.waitForLoadState("networkidle");
  await page.locator(".ProseMirror").click();
  await page.keyboard.type(` ${marker}`);
  await page.getByRole("button", { name: "Publish" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible" });
  await dialog.getByRole("button", { name: "Publish" }).click();

  await page.goto("/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(marker)).toBeVisible();
});

test("the sprint report rejects a bad id and renders a real one", async ({ page }) => {
  await page.goto("/w/demo/p/DEMO/sprints/s12");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

  await page.goto("/w/demo/p/DEMO/sprints/00000000-0000-4000-8000-000000000050");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Demo Sprint 1" })).toBeVisible();
  await expect(page.getByText("Burndown")).toBeVisible();
});

test("core pages load without uncaught client errors", async ({ page }) => {
  const errors: string[] = [];
  let currentRoute = "";
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    // Chrome blocks beforeunload dialogs for script-driven navigation; the app's
    // unsaved-change warning is exercised separately and is not a page error.
    // Admin routes return an intentional 404 for this non-admin session.
    const expectedAdmin404 = currentRoute.startsWith("/admin") && message.text().includes("404");
    if (message.type() === "error" && !message.text().includes("beforeunload") && !expectedAdmin404) {
      errors.push(message.text());
    }
  });
  // Admin routes are deliberately checked as 404 for this non-admin session;
  // the admin-lifecycle spec covers the signed-in admin view.
  for (const [route, status] of [
    ["/w/demo", 200],
    ["/w/demo/p/DEMO/board", 200],
    ["/w/demo/p/DEMO/backlog", 200],
    ["/w/demo/p/DEMO/issues", 200],
    ["/w/demo/issues/DEMO-1", 200],
    ["/w/demo/wiki/DOCS", 200],
    ["/w/demo/search?q=DEMO-1", 200],
    ["/w/demo/notifications", 200],
    ["/w/demo/p/DEMO/sprints", 200],
    ["/w/demo/p/DEMO/epics", 200],
    ["/w/demo/settings/members", 200],
    ["/account/profile", 200],
    ["/account/security", 200],
    ["/account/notifications", 200],
    ["/admin", 404],
    ["/admin/users", 404],
    ["/admin/workspaces", 404],
    ["/admin/health", 404],
    ["/admin/announcements", 404],
  ] as const) {
    currentRoute = route;
    const response = await page.goto(route);
    expect(response?.status(), `${route} returned ${response?.status()}`).toBe(status);
    await page.waitForLoadState("networkidle");
  }
  expect(errors).toEqual([]);
});
