import { expect, test } from "playwright/test";
import { signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

const sheet = (page: import("playwright/test").Page) => page.locator('[data-slot="issue-sheet"]');

test("clicking a board card opens the sheet at once; Back closes and Forward reopens", async ({ page }) => {
  await page.goto("/w/demo/p/DEMO/board");
  const card = page.locator('[data-slot="issue-card"]').first();
  await expect(card).toBeVisible();
  const key = (await card.getAttribute("href"))?.split("/").pop() ?? "";
  expect(key).toMatch(/^DEMO-\d+$/);

  await card.click();
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).locator("h1")).not.toBeEmpty();
  expect(page.url()).toContain(`selected=${key}`);

  await page.goBack();
  await expect(sheet(page)).toBeHidden({ timeout: 5000 });

  await page.goForward();
  await expect(sheet(page)).toBeVisible({ timeout: 5000 });
  await expect(sheet(page).locator("h1")).not.toBeEmpty();

  await page.keyboard.press("Escape");
  await expect(sheet(page)).toBeHidden({ timeout: 5000 });
  // Focus returns to the card that opened the sheet.
  await expect(page.locator(`[data-slot="issue-card"][href$="/issues/${key}"]`)).toBeFocused({ timeout: 5000 });
});

test("Ctrl+click on a card opens the full page in a new tab without opening the sheet", async ({ context, page }) => {
  await page.goto("/w/demo/p/DEMO/board");
  const card = page.locator('[data-slot="issue-card"]').first();
  await expect(card).toBeVisible();

  const newPagePromise = context.waitForEvent("page");
  await card.click({ modifiers: ["Control"] });
  const newPage = await newPagePromise;
  await newPage.waitForLoadState("domcontentloaded");
  expect(newPage.url()).toMatch(/\/w\/demo\/issues\/DEMO-\d+$/);
  await expect(sheet(page)).toBeHidden();
});
