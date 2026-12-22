import { expect, test } from "playwright/test";
import { SEED_EMAILS } from "../db/seed-ids";
import { gotoReady } from "./helpers";

/**
 * Demo mode. One stack is either in demo mode or not, so the two halves select themselves:
 * - default (CI): the app runs without DEMO_MODE; only "demo mode off" runs.
 * - E2E_DEMO_MODE=1: start the app with DEMO_MODE=1 on the seeded stack; only "demo mode on" runs.
 * The demo accounts skip the sign-in rate limits and the resend cooldown, so no cleanup is needed.
 */
const DEMO_ON = process.env.E2E_DEMO_MODE === "1";

const BADGE = '[data-slot="demo-badge"]';
/** React can briefly keep a hidden copy of the streamed page in the DOM; assert the one people see. */
const visibleBadge = (page: import("playwright/test").Page) => page.locator(BADGE).filter({ visible: true });
const ROLES = [
  { button: /^System admin/, email: SEED_EMAILS.admin, home: /\/admin(\/|$)/, shell: true },
  { button: /^Project admin/, email: SEED_EMAILS.owner, home: /\/w(\/|$)/, shell: false },
  { button: /^Project member/, email: SEED_EMAILS.member, home: /\/w(\/|$)/, shell: false },
] as const;

test.describe("demo mode on", () => {
  test.skip(!DEMO_ON, "needs the app started with DEMO_MODE=1 (run with E2E_DEMO_MODE=1)");

  for (const role of ROLES) {
    test(`sign in as ${role.email} with the picker and the pre-filled code`, async ({ page }) => {
      await gotoReady(page, "/login");
      await expect(visibleBadge(page)).toHaveText("Demo mode");

      // Picking a role only fills the email; nothing is submitted.
      await page.getByRole("button", { name: role.button }).click();
      await expect(page.locator("#login-email")).toHaveValue(role.email);
      await expect(page).toHaveURL(/\/login$/);

      await page.locator('button[type="submit"]').click();
      await page.waitForURL(/\/login\/code/);
      await expect(visibleBadge(page)).toBeVisible();
      // The code never travels in the URL.
      expect(page.url()).not.toMatch(/\d{6}/);

      // The code is filled in and consumed; the person presses Sign in.
      const boxes = page.locator('[data-slot="otp-box"]');
      await expect(boxes).toHaveCount(6);
      for (let i = 0; i < 6; i++) await expect(boxes.nth(i)).toHaveValue(/^\d$/);
      expect(await page.evaluate(() => window.sessionStorage.getItem("demo-login-code"))).toBeNull();
      await page.getByRole("button", { name: "Sign in", exact: true }).click();

      await page.waitForURL(role.home, { timeout: 15_000 });
      // One strip in the root layout covers every page: exactly one badge, and never inside the shell's top bar.
      await expect(visibleBadge(page)).toHaveCount(1);
      await expect(page.locator(`header ${BADGE}`)).toHaveCount(0);
      if (!role.shell) {
        // /w is the workspace picker (site navbar); the workspace itself is the app shell.
        // The landing may already be inside the shell — and the rail links to /w/demo
        // twice (workspace tile and Home) — so only the picker's own link is clicked.
        const pickerLink = page.locator("main").locator('a[href="/w/demo"]');
        if (await pickerLink.count()) {
          await pickerLink.first().click();
          await page.waitForURL(/\/w\/demo/);
        }
        await expect(visibleBadge(page)).toHaveCount(1);
        await expect(page.locator(`header ${BADGE}`)).toHaveCount(0);
      }
    });
  }

  test("the normal email form still works next to the picker", async ({ page }) => {
    await gotoReady(page, "/login");
    await expect(page.locator("#login-email")).toBeEditable();
    await page.fill("#login-email", "someone.else@example.test");
    await expect(page.locator("#login-email")).toHaveValue("someone.else@example.test");
  });
});

test.describe("demo mode off", () => {
  test.skip(DEMO_ON, "this stack runs in demo mode");

  test("the login and code pages show no role buttons and no badge", async ({ page }) => {
    await gotoReady(page, "/login");
    await expect(page.locator("#login-email")).toBeVisible();
    await expect(page.locator('[data-slot="demo-roles"]')).toHaveCount(0);
    await expect(page.locator(BADGE)).toHaveCount(0);
    await expect(page.locator('[data-slot="demo-banner"]')).toHaveCount(0);

    await gotoReady(page, `/login/code?email=${encodeURIComponent(SEED_EMAILS.owner)}`);
    await expect(page.locator('[data-slot="otp-box"]').first()).toBeVisible();
    await expect(page.locator(BADGE)).toHaveCount(0);
  });
});
