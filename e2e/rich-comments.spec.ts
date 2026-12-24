import { Buffer } from "node:buffer";
import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64");

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("rich comment posts formatted, and its image zooms in the lightbox", async ({ page }) => {
  // gotoReady bounds the idle wait: the ticket page holds an SSE stream open.
  await gotoReady(page, "/w/demo/tickets/DEMO-2");

  const stamp = Date.now();
  const editor = page.getByRole("textbox", { name: "Write a comment" }).first();
  await editor.click();
  await page.keyboard.type(`rich ${stamp} text`);
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Bold", exact: true }).click();

  await page.getByLabel("Attach files").setInputFiles({ name: `shot-${stamp}.png`, mimeType: "image/png", buffer: PNG_1X1 });
  await page.getByRole("button", { name: "Comment", exact: true }).click();

  await expect(page.getByText(`rich ${stamp} text`)).toBeVisible();
  expect(await page.locator("strong", { hasText: `rich ${stamp} text` }).count()).toBeGreaterThan(0);

  // The attached image shows as a thumbnail chip; clicking it opens the lightbox.
  const chip = page.getByRole("button", { name: new RegExp(`Preview shot-${stamp}`) }).first();
  await expect(chip).toBeVisible();
  await chip.click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(new RegExp(`shot-${stamp}`))).toBeVisible();
  await dialog.getByRole("button", { name: "Zoom in" }).click();
  await expect(dialog.getByRole("button", { name: "Fit to screen" })).toHaveText("125%");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
