import { expect, test } from "playwright/test";
import { createIssueWithKeyboard, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("creates an issue with only the keyboard", async ({ page }) => {
  const summary = `Keyboard created ${Date.now()}`;
  const key = await createIssueWithKeyboard(page, summary);

  expect(key).toMatch(/^DEMO-\d+$/);
  await expect(page.getByText(summary)).toBeVisible();
});

test("keeps description formatting across save and reload", async ({ page }) => {
  // A fresh issue every run, so the assertion never depends on earlier saves.
  const key = await createIssueWithKeyboard(page, `Format ${Date.now()}`);
  await page.goto(`/w/demo/issues/${key}`);
  await page.waitForLoadState("networkidle");

  // One word, so selecting it is a single word-wise keystroke.
  const marker = `roundtrip${Date.now()}`;
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.locator(".ProseMirror");
  await editor.click();
  await page.keyboard.type(marker);
  await page.keyboard.press("Control+Shift+ArrowLeft");
  await page.keyboard.press("Control+B");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Description saved")).toBeVisible();

  await page.reload();
  // Read mode shows the stored document itself, not a reduced rendering of it.
  await expect(page.locator(".ProseMirror strong", { hasText: marker })).toBeVisible();
});

test("pastes or browses one file into the attachments", async ({ page }) => {
  const key = await createIssueWithKeyboard(page, `Upload ${Date.now()}`);
  await page.goto(`/w/demo/issues/${key}`);
  // The file input's handler only exists once the page has hydrated.
  await page.waitForLoadState("networkidle");

  const name = `e2e-upload-${Date.now()}.txt`;
  await page.setInputFiles('input[type="file"]', {
    name,
    mimeType: "text/plain",
    buffer: Buffer.from("hello from the end-to-end test"),
  });

  await expect(page.getByText(name)).toBeVisible();
  await expect(page.getByText("Uploaded").first()).toBeVisible();
  await expect(page.getByRole("button", { name: `Delete ${name}` })).toBeVisible();
});
