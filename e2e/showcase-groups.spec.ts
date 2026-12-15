import { expect, test } from "playwright/test";

/**
 * Group chip bar on /showcase: "All" is the default, picking a group shows only
 * that group's sections and scopes the DOM-discovered side nav to them.
 */
test("group chips filter sections and scope the side nav", async ({ page }) => {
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

  // Scope to the chip bar: demo sections elsewhere on the page have their own "All" chips.
  const chips = page.getByRole("group", { name: "Showcase groups" });
  const allChip = chips.getByRole("button", { name: "All", exact: true });
  await expect(allChip).toHaveAttribute("aria-pressed", "true");

  // Pick Wiki: only its sections stay mounted, and the side nav follows.
  await chips.getByRole("button", { name: "Wiki", exact: true }).click();
  await expect(chips.getByRole("button", { name: "Wiki", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Versions and diff" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Buttons", exact: true })).toHaveCount(0);
  const wikiCount = await page.locator("[data-showcase-section]").count();
  expect(wikiCount).toBeGreaterThan(0);
  expect(wikiCount).toBeLessThan(total);

  const nav = page.locator("aside nav");
  await expect(nav).toContainText("Versions and diff");
  await expect(nav).not.toContainText("Buttons");

  // Back to All restores the full catalogue.
  await allChip.click();
  await expect.poll(() => page.locator("[data-showcase-section]").count()).toBe(total);
  await expect(page.getByRole("heading", { name: "Buttons", exact: true })).toBeVisible();
});
