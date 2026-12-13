import { expect, test } from "playwright/test";
import { gotoReady } from "./helpers";

test("the offline page renders its Try again control", async ({ page }) => {
  await gotoReady(page, "/offline.html");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("a service-worker-controlled page falls back to the offline page when offline", async ({ context, page }) => {
  await gotoReady(page, "/");
  // Registration is production-only by design (components/system/service-worker-register.tsx),
  // so this leg only runs against a production build, as in CI.
  let controlled = await page
    .waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 10000 })
    .then(() => true)
    .catch(() => false);
  if (!controlled) {
    await page.reload();
    controlled = await page
      .waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 10000 })
      .then(() => true)
      .catch(() => false);
  }
  test.skip(!controlled, "service worker only registers in production builds");

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});
