import { Buffer } from "node:buffer";
import { expect, test } from "playwright/test";

const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64");

test("landing demo: type and format in the editor, preview a picked image in the lightbox", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Try the description editor" })).toBeVisible();

  // The editor is live immediately: type, select all, bold.
  const editor = page.getByRole("textbox", { name: "Page content" });
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" landing demo text");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(page.locator("strong", { hasText: "landing demo text" })).toBeVisible();

  // The fake uploader only previews locally: pick a file, see its tile, open the lightbox.
  const stamp = Date.now();
  await page.getByLabel("Pick files for the demo uploader").setInputFiles({
    name: `landing-${stamp}.png`,
    mimeType: "image/png",
    buffer: PNG_1X1,
  });
  const tile = page.getByRole("button", { name: `landing-${stamp}.png`, exact: true });
  await expect(tile).toBeVisible();
  await tile.click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(`landing-${stamp}.png`)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
