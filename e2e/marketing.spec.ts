import { expect, test } from "playwright/test";
import { signInAs } from "./helpers";

/** The root route: a public marketing page for signed-out visitors, a redirect to the workspaces for everyone else. */

test("a signed-out visitor sees the marketing page and can only sign in", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Jira and Confluence in one app");

  // No public signup: the one account call to action is Sign in, never signup.
  await expect(page.getByRole("link", { name: /sign up|create account|get started|register/i })).toHaveCount(0);
  await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("the marketing page shows how to run it locally, and offers Contact us", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");

  await expect(page.getByRole("link", { name: "Contact us" }).first()).toHaveAttribute("href", /^mailto:/);

  const section = page.locator("#run-locally");
  await expect(section.getByRole("heading", { level: 2, name: "Run it on your own machine." })).toBeVisible();
  await expect(section).toContainText("bash scripts/quickstart.sh");
  // The follow-up "then open …" line is gone on purpose: the docs cover it.
  await expect(section).not.toContainText("http://localhost:11125");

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

test("the feature switchers work by keyboard, lazily, in both languages, on a phone and with reduced motion", async ({ page, context }) => {
  // Reduced motion on: the switcher must still swap the demo instantly.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  const wiki = page.locator("#wiki");
  const tabs = wiki.getByRole("tab");
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  // Demos mount on first view only: the history demo is not in the DOM yet.
  await expect(wiki.getByText("Version 4")).toHaveCount(0);

  // Keyboard: focus the selected tab, move with the arrow key.
  await tabs.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(1)).toBeFocused();
  // The newly shown demo mounted and shows the version list.
  await expect(wiki.getByText("Version 4").first()).toBeVisible();

  // Japanese: same switcher, translated labels, and it still switches.
  await context.addCookies([{ name: "NEXT_LOCALE", value: "ja", url: "http://localhost:4000" }]);
  await page.reload();
  const jaWiki = page.locator("#wiki");
  await expect(jaWiki.getByRole("heading", { level: 2 })).toContainText("互いの変更を上書きせずに");
  const jaTabs = jaWiki.getByRole("tab");
  await jaTabs.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(jaTabs.nth(1)).toHaveAttribute("aria-selected", "true");

  // Phone width: nothing sticks out sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  // The second level (the pill switcher inside Plan to report) also switches.
  const features = page.locator("#features");
  const triage = features.getByRole("tab", { name: /トリアージ|Triage/ });
  await expect(triage).toHaveAttribute("aria-selected", "true");
  const backlog = features.getByRole("tab", { name: /バックログ|Backlog/ });
  await backlog.click();
  await expect(backlog).toHaveAttribute("aria-selected", "true");
});

test("the My day section explains the plan, the timer and the team view", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("#my-day");
  await expect(section.getByRole("heading", { level: 2 })).toContainText("Your day, planned from the work itself.");
  // The sketch is decorative and needs no interaction.
  await expect(section.locator('[aria-hidden="true"]').first()).toBeVisible();
  // Highlight marks render as marks, never as literal tags.
  await expect(section.locator("mark").first()).toBeVisible();
  await expect(section).not.toContainText("<mark>");
});
