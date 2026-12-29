import { expect, test } from "playwright/test";
import { createTicketWithKeyboard, gotoReady, signIn } from "../helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

const dropzone = (page: import("playwright/test").Page) => page.locator('[data-slot="attachment-dropzone"] input[type="file"]');

// The dropzone lives behind the Attachments section's own add button now.
const openDropzone = async (page: import("playwright/test").Page) => {
  await page.getByRole("button", { name: "Add attachment" }).first().click();
  await expect(dropzone(page)).toBeVisible();
};

const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64");

test("upload, preview in the lightbox, and delete an attachment from the ticket page", async ({ page }) => {
  const stamp = Date.now();
  const key = await createTicketWithKeyboard(page, `Attachments ${stamp}`);
  await gotoReady(page, `/w/demo/tickets/${key}`);

  const textName = `notes-${stamp}.txt`;
  const imageName = `shot-${stamp}.png`;
  await openDropzone(page);
  await dropzone(page).setInputFiles([
    { name: textName, mimeType: "text/plain", buffer: Buffer.from("hello attachments") },
    { name: imageName, mimeType: "image/png", buffer: PNG_1X1 },
  ]);

  // Both files land in the stored list (the image as a previewable grid item).
  await expect(page.getByRole("button", { name: `Preview ${imageName}` })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(textName).first()).toBeVisible();

  // Preview opens the lightbox with the image; Escape closes it.
  await page.getByRole("button", { name: `Preview ${imageName}` }).click();
  const lightbox = page.getByRole("dialog").filter({ hasText: imageName });
  await expect(lightbox.getByRole("img", { name: imageName })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(lightbox).toBeHidden();

  // Deleting the text file asks first, then removes it for good.
  await page.getByRole("button", { name: `Delete ${textName}` }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Delete this attachment?");
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("button", { name: textName, exact: true })).toBeHidden();

  await page.reload();
  await page.waitForLoadState("load");
  await expect(page.getByText(textName)).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Preview ${imageName}` })).toBeVisible();
});

test("cancel stops an in-flight upload and leaves nothing stored", async ({ page }) => {
  const stamp = Date.now();
  const key = await createTicketWithKeyboard(page, `Cancel upload ${stamp}`);
  await gotoReady(page, `/w/demo/tickets/${key}`);

  // Hold every storage PUT so the upload stays in flight until cancelled.
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    return route.abort().catch(() => undefined);
  });

  const name = `slow-${stamp}.bin`;
  await openDropzone(page);
  await dropzone(page).setInputFiles({ name, mimeType: "application/octet-stream", buffer: Buffer.alloc(64 * 1024, 1) });
  const item = page.locator("li", { hasText: name });
  await expect(item.getByRole("button", { name: "Cancel" })).toBeVisible({ timeout: 10_000 });
  await item.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText(name)).toBeHidden();

  await page.unrouteAll({ behavior: "wait" });
  await page.reload();
  await page.waitForLoadState("load");
  await expect(page.getByText(name)).toHaveCount(0);
});

test("a failed upload shows its error and Retry completes it", async ({ page }) => {
  const stamp = Date.now();
  const key = await createTicketWithKeyboard(page, `Retry upload ${stamp}`);
  await gotoReady(page, `/w/demo/tickets/${key}`);

  let failPuts = true;
  await page.route("**/*", async (route) => {
    if (route.request().method() === "PUT" && failPuts) return route.abort();
    return route.continue();
  });

  const name = `retry-${stamp}.txt`;
  await openDropzone(page);
  await dropzone(page).setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from("retry me") });
  const item = page.locator("li", { hasText: name });
  await expect(item.getByRole("alert")).toBeVisible({ timeout: 10_000 });

  failPuts = false;
  await item.getByRole("button", { name: /Retry/ }).click();
  await expect(page.getByText("Uploaded", { exact: true }).first()).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await page.waitForLoadState("load");
  await expect(page.getByText(name)).toBeVisible();
});
