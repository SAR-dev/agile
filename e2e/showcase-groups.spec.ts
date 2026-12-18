import { expect, test } from "playwright/test";

/**
 * Side nav on /showcase: sections are listed under group headings and the search box narrows the
 * list. The page itself is never filtered, so every section stays mounted.
 */
test("side nav groups sections and the search box narrows it", async ({ page }) => {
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

  const search = page.locator("aside").getByRole("searchbox", { name: "Search sections" });
  await search.fill("Versions and diff");
  await expect(nav).toContainText("Versions and diff");
  await expect(nav).not.toContainText("Buttons");
  // Content is untouched.
  expect(await page.locator("[data-showcase-section]").count()).toBe(total);

  // Enter jumps to the first match and Escape restores the full list.
  await search.press("Enter");
  await expect(page.getByRole("heading", { name: "Versions and diff" })).toBeInViewport();
  await search.press("Escape");
  await expect(nav).toContainText("Buttons");
});

test("mobile: search and grouped jump select fit at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/showcase");
  await page.getByRole("heading", { name: "Component showcase" }).waitFor();
  const search = page.getByRole("searchbox", { name: "Search sections" }).first();
  await expect(search).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Jump to section" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
