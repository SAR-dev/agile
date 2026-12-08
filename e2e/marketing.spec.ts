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
