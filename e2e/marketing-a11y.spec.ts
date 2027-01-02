import { expect, test } from "playwright/test";
import { gotoReady } from "./helpers";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("the Japanese brand stays on one line at phone width without overflow", async ({ context, page, baseURL }) => {
  const host = new URL(baseURL ?? "http://localhost:4000").hostname;
  await context.addCookies([{ name: "NEXT_LOCALE", value: "ja", domain: host, path: "/" }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoReady(page, "/");
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  const brand = page.getByRole("link", { name: /Agile|ワークスペース/ }).first();
  await expect(brand).toBeVisible();
  const box = await brand.boundingBox();
  expect(box?.height ?? 99).toBeLessThan(40);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("landing stories stay still and no pause button is offered", async ({ page }) => {
    await gotoReady(page, "/");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(2000);
    await expect(page.getByRole("button", { name: /animations/ })).toHaveCount(0);
  });
});
