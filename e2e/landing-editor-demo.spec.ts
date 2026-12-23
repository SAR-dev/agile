import { expect, test } from "playwright/test";

test("landing demo: type and format in the editor", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Write it once. Make it clear." })).toBeVisible();

  // The editor is live immediately: type, select all, bold.
  const editor = page.getByRole("textbox", { name: "Page content" }).first();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" landing demo text");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(page.locator("strong", { hasText: "landing demo text" })).toBeVisible();
});
