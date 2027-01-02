import { expect, test } from "playwright/test";

/**
 * Side nav on /showcase: sections are listed under group headings. The page itself is never
 * filtered, so every section stays mounted.
 */
// The jump scrolls a 47k-px catalogue: with smooth scrolling the heading can
// still be travelling when the assertion runs, so make the jump instant.
test.use({ reducedMotion: "reduce" });

test("side nav groups sections", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/showcase");
  await page.getByRole("heading", { name: "Component showcase" }).waitFor();
  // Sections mount from lazy chunks; scroll once so the whole catalogue is in the DOM.
  for (let i = 0; i < 45; i++) {
    await page.evaluate(() => window.scrollBy(0, 2000));
    await page.waitForTimeout(100);
  }
  await page.evaluate(() => window.scrollTo(0, 0));

  const total = await page.locator("[data-showcase-section]").count();
  expect(total).toBeGreaterThan(50);

  // The old chip bar is gone.
  await expect(page.getByRole("group", { name: "Showcase groups" })).toHaveCount(0);

  const nav = page.locator("aside nav");
  await expect(nav.getByText("Foundations", { exact: true })).toBeVisible();
  await expect(nav.getByText("Wiki", { exact: true })).toBeVisible();

  // Clicking a nav entry jumps to that section; the content stays mounted.
  await nav.getByRole("link", { name: "Versions and diff" }).click();
  // Smooth scrolling across the whole catalogue can take a moment on a cold page.
  await expect(page.getByRole("heading", { name: "Versions and diff" })).toBeInViewport({ timeout: 15_000 });
  expect(await page.locator("[data-showcase-section]").count()).toBe(total);
});

test("desktop: the grouped section index is visible without overflow", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/showcase");
  await page.getByRole("heading", { name: "Component showcase" }).waitFor();
  await expect(page.getByRole("navigation", { name: "On this page" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
