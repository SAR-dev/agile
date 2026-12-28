import { expect, test } from "playwright/test";
import { signInAs } from "./helpers";

/** The root route: a public marketing page for signed-out visitors, a redirect to the workspaces for everyone else. */

test("a signed-out visitor sees the marketing page and can only sign in", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("A ticket tracker and wiki you can make your own");

  // No public signup: the one account call to action is Sign in, never signup.
  await expect(page.getByRole("link", { name: /sign up|create account|get started|register/i })).toHaveCount(0);
  await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("the docs site is public, shares the homepage header, and switches language in place", async ({ page }) => {
  const response = await page.goto("/docs/docker");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/docs\/docker$/);
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();

  await page.getByRole("button", { name: "日本語" }).click();
  await expect(page).toHaveURL(/\/docs\/docker$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Docker");
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  await expect(page.getByText("英語版のみ", { exact: false })).toHaveCount(0);
});

test("section links scroll within the page and do not leave it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Explore the features" }).click();
  await expect(page).toHaveURL(/\/#features$/);
  await expect(page.getByRole("heading", { name: "Everything your sprint needs." })).toBeVisible();
});

test("a signed-in person skips the marketing page", async ({ context, page, baseURL }) => {
  await signInAs(context, baseURL ?? "http://localhost:4000", "owner@example.test");
  await page.goto("/");
  await expect(page).toHaveURL(/\/w(\/|$)/);
});

test("pages outside the app shell carry the site navbar, and its brand returns to root", async ({ page }) => {
  for (const path of ["/showcase", "/maintenance"]) {
    await page.goto(path);
    await expect(page.getByRole("banner").locator('a[href="/"]').first()).toHaveAttribute("href", "/");
  }
  // Click through from the light maintenance page (the showcase page is still
  // hydrating its demos when Playwright clicks, which swallows the first one).
  await page.goto("/maintenance");
  await page.getByRole("banner").locator('a[href="/"]').first().click();
  await expect(page).toHaveURL(/\/$/);
});

test("the top-bar sign-out button ends the session", async ({ context, page, baseURL }) => {
  await signInAs(context, baseURL ?? "http://localhost:4000", "owner@example.test");
  await page.goto("/w/demo");

  // The workspace shell signs out from the rail's account menu ("Log out").
  await page
    .getByRole("button", { name: /^Account: / })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);

  // The session is really gone: a workspace page now redirects back to sign-in.
  await page.goto("/w/demo");
  await expect(page).toHaveURL(/\/login/);
});

test("the workspace menu links back to the workspace home and the top bar does not repeat the workspace", async ({
  context,
  page,
  baseURL,
}) => {
  await signInAs(context, baseURL ?? "http://localhost:4000", "owner@example.test");
  await page.goto("/w/demo/projects");
  // The top bar starts at the page: no workspace crumb linking home.
  await expect(page.getByRole("banner").locator('a[href="/w/demo"]')).toHaveCount(0);
  // Rail tile (top-left) opens the workspace menu; the current workspace leads home.
  await page.getByRole("button", { name: /^Workspace menu:/ }).click();
  await page.getByRole("menuitem", { name: /Demo/i }).first().click();
  await expect(page).toHaveURL(/\/w\/demo(\/|$)/);
});

test("the Day plan section says what it does, down to the daily report", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("#day-plan");
  await expect(section.getByRole("heading", { level: 2 })).toContainText("Your daily report writes itself");
  await expect(section.getByRole("listitem")).toContainText(["Add your tasks", "Press Start", "Get your report"]);
});
