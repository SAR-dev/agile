import { expect, test } from "playwright/test";
import { signInAs } from "./helpers";

/** The root route: a public marketing page for signed-out visitors, a redirect to the workspaces for everyone else. */

test("a signed-out visitor sees the marketing page and can only sign in", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Issues, sprints and a wiki");

  // Invitation only: the one call to action is Sign in, never signup.
  await expect(page.getByRole("link", { name: /sign up|create account|get started|register/i })).toHaveCount(0);
  await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("anyone can email to request workspace access from the marketing page", async ({ page }) => {
  await page.goto("/");
  const mailto = page.getByRole("link", { name: /email to request access/i });
  await expect(mailto).toHaveAttribute("href", /^mailto:kikuyarafi@gmail\.com\?subject=/);
  await expect(page.getByText("kikuyarafi@gmail.com").first()).toBeVisible();
});

test("section links scroll within the page and do not leave it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Page sections" }).getByRole("link", { name: "Self-hosting" }).click();
  await expect(page).toHaveURL(/\/#self-hosting$/);
  await expect(page.getByRole("heading", { name: "Your data stays on your server." })).toBeVisible();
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

  await page
    .getByRole("banner")
    .getByRole("button", { name: /sign out/i })
    .click();
  await expect(page).toHaveURL(/\/login$/);

  // The session is really gone: a workspace page now redirects back to sign-in.
  await page.goto("/w/demo");
  await expect(page).toHaveURL(/\/login/);
});

test("the workspace shell icon and workspace name link back to the root page", async ({ context, page, baseURL }) => {
  await signInAs(context, baseURL ?? "http://localhost:4000", "owner@example.test");
  await page.goto("/w/demo");
  // Top bar: the first breadcrumb segment (workspace name) links to root.
  await expect(page.getByRole("banner").getByRole("link").first()).toHaveAttribute("href", "/");
  // Rail tile (top-left icon) links to root too.
  expect(await page.locator('a[href="/"]').count()).toBeGreaterThanOrEqual(2);
  await page.getByRole("banner").getByRole("link").first().click();
  await expect(page).toHaveURL(/\/w(\/|$)/);
});
