import { expect, test } from "playwright/test";
import { gotoReady } from "./helpers";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("the landing PauseButton appears while a story plays and toggles to Play", async ({ page }) => {
  await gotoReady(page, "/");
  const pause = page.getByRole("button", { name: "Pause animations" });
  // Stories only play while mostly on screen, so scroll like a visitor until one starts.
  for (let i = 0; i < 12; i += 1) {
    await page.evaluate((y) => window.scrollTo(0, y), i * 600);
    if (await pause.isVisible().catch(() => false)) break;
    await page.waitForTimeout(400);
  }
  await expect(pause).toBeVisible();
  await pause.click();
  await expect(page.getByRole("button", { name: "Play animations" })).toBeVisible();
  await page.getByRole("button", { name: "Play animations" }).click();
  await expect(pause).toBeVisible();
});

test("the branding copy button shows a Copied state", async ({ page }) => {
  await gotoReady(page, "/");
  await page.getByRole("heading", { name: "Make it unmistakably yours." }).scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Copy branding settings" }).first().click();
  await expect(page.getByText("Copied", { exact: true }).first()).toBeVisible();
});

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
