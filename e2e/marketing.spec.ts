import { expect, test } from "playwright/test";
import { signInAs } from "./helpers";

/** The root route: a public marketing page for signed-out visitors, a redirect to the workspaces for everyone else. */

test("a signed-out visitor sees the marketing page and can only sign in", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Manage sprints and write docs");

  // No public signup: the one account call to action is Sign in, never signup.
  await expect(page.getByRole("link", { name: /sign up|create account|get started|register/i })).toHaveCount(0);
  await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("the marketing page shows how to run it locally", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");

  const section = page.locator("#run-locally");
  await expect(section.getByRole("heading", { level: 2, name: "See it running on your machine." })).toBeVisible();
  await expect(section).toContainText("bash scripts/quickstart.sh");
  await expect(section).toContainText("http://localhost:11125");

  // The copy button has a name, copies the command without the decorative prompt, and shows a copied state.
  await section.getByRole("button", { name: "Copy command" }).click();
  await expect(section.getByRole("button", { name: "Copied" })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(
    'mkdir agile && cd agile\ndocker pull ghcr.io/sar-dev/agile:latest\ndocker run --rm --user root -v "$PWD:/out" ghcr.io/sar-dev/agile:latest cp -rp /deploy/. /out/\nAPP_IMAGE=ghcr.io/sar-dev/agile:latest bash scripts/quickstart.sh',
  );
});

test("the run-locally call to action opens the Docker docs page while signed out", async ({ page }) => {
  await page.goto("/");
  const cta = page.locator("#run-locally").getByRole("link", { name: "Customize your setup" });
  await expect(cta).toHaveAttribute("href", "/docs/docker");
  await cta.click();

  await expect(page).toHaveURL(/\/docs\/docker$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Run it with Docker");
  await expect(page.getByRole("heading", { level: 2, name: "Troubleshooting" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "On this page" }).getByRole("link", { name: "The stack" })).toHaveAttribute(
    "href",
    "#stack",
  );

  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("the Docker docs page is public and carries no workspace redirect", async ({ page }) => {
  const response = await page.goto("/docs/docker");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/docs\/docker$/);
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
});

test("section links scroll within the page and do not leave it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Page sections" }).getByRole("link", { name: "Self-hosting" }).click();
  await expect(page).toHaveURL(/\/#self-hosting$/);
  await expect(page.getByRole("heading", { name: "Your data never has to leave home." })).toBeVisible();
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

test("the My day section says what it does, down to the daily report", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("#my-day");
  await expect(section.getByRole("heading", { level: 2 })).toContainText("get your daily report");
  await expect(section.getByRole("listitem")).toContainText(["Add your tasks", "Press Start", "Get your report"]);
});

test("the discussions section says how to keep the decision findable", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("#discussions");
  await expect(section.getByRole("heading", { level: 2 })).toHaveText("Find the decision without rereading the thread");
  await expect(section.getByRole("listitem")).toContainText(["Pin the summary", "Close finished threads", "Bring them back anytime"]);
});
