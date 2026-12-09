import { expect, test } from "playwright/test";
import { setAttachmentQuota } from "./fixtures";
import { gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

const dropzone = (page: import("playwright/test").Page) => page.locator('[data-slot="attachment-dropzone"] input[type="file"]');

test("E7: files over 25 MB are rejected before upload", async ({ page }) => {
  await gotoReady(page, "/w/demo/issues/DEMO-1");
  await dropzone(page).setInputFiles({
    name: "huge.bin",
    mimeType: "application/octet-stream",
    buffer: Buffer.alloc(26 * 1024 * 1024, 1),
  });
  await expect(page.getByRole("alert").filter({ hasText: /over the 25 MB limit/ })).toBeVisible();
  await expect(page.getByText("Uploaded", { exact: true })).toHaveCount(0);
});

test("E7: executable extensions are rejected before upload", async ({ page }) => {
  await gotoReady(page, "/w/demo/issues/DEMO-1");
  await dropzone(page).setInputFiles({
    name: "payload.exe",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("MZ"),
  });
  await expect(page.getByRole("alert").filter({ hasText: /not an allowed file type/ })).toBeVisible();
});

test("E7: a full workspace quota rejects the upload on confirmation", async ({ page }) => {
  await setAttachmentQuota("demo", 1);
  try {
    await gotoReady(page, "/w/demo/issues/DEMO-1");
    await dropzone(page).setInputFiles({
      name: "quota.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("small file"),
    });
    await expect(page.getByRole("alert").filter({ hasText: /storage quota is full/i })).toBeVisible({ timeout: 15_000 });
  } finally {
    await setAttachmentQuota("demo", null);
  }
});
