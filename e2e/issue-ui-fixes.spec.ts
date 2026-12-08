import { expect, type Page, test } from "playwright/test";
import { createIssueWithKeyboard, signIn } from "./helpers";

/**
 * Interaction bugs from the issue UI audit that service tests cannot see.
 * Needs the dev stack, the seeded demo workspace and working object storage
 * (RustFS, or a moto S3 server standing in for it).
 */

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** A 1x1 PNG, enough for the editor and the upload path. */
const PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

/** Paste an image file into the element matching `selector`, like a pasted screenshot. */
async function pasteImage(page: Page, selector: string) {
  await page.evaluate(
    ({ selector: target, base64 }) => {
      const element = document.querySelector(target);
      if (!element) throw new Error(`Nothing matches ${target}`);
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([bytes], "", { type: "image/png" }));
      element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    },
    { selector, base64: PNG_BASE64 },
  );
}

/** Drop a small text file on the element matching `selector`. */
async function dropTextFile(page: Page, selector: string, name: string) {
  await page.evaluate(
    ({ selector: target, fileName }) => {
      const element = document.querySelector(target);
      if (!element) throw new Error(`Nothing matches ${target}`);
      const data = new DataTransfer();
      data.items.add(new File(["hello from the end-to-end test"], fileName, { type: "text/plain" }));
      for (const type of ["dragenter", "dragover", "drop"]) {
        element.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }));
      }
    },
    { selector, fileName: name },
  );
}

async function openIssuePage(page: Page, summary: string): Promise<string> {
  const key = await createIssueWithKeyboard(page, summary);
  await page.goto(`/w/demo/issues/${key}`);
  await page.waitForLoadState("networkidle");
  return key;
}

test("saves a description that contains a pasted image (1)", async ({ page }) => {
  await openIssuePage(page, `Image description ${Date.now()}`);

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.locator(".ProseMirror").click();
  const marker = `withimage${Date.now()}`;
  await page.keyboard.type(marker);
  await pasteImage(page, ".ProseMirror");
  await expect(page.locator(".ProseMirror img")).toBeVisible();

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Description saved")).toBeVisible();
  await expect(page.getByText("Invalid input")).toHaveCount(0);

  await page.reload();
  await expect(page.locator(".ProseMirror img")).toBeVisible();
  await expect(page.locator(".ProseMirror", { hasText: marker })).toBeVisible();
});

test("the side sheet reflects a comment, an upload and repeated saves without a reload (2)", async ({ page }) => {
  const key = await createIssueWithKeyboard(page, `Sheet freshness ${Date.now()}`);
  await page.goto(`/w/demo/p/DEMO/issues?selected=${key}`);
  await page.waitForLoadState("networkidle");
  const sheet = page.locator('[data-slot="issue-sheet"]');
  await expect(sheet.getByText("Attachments")).toBeVisible();

  // A posted comment shows up in the open sheet.
  const comment = `sheet comment ${Date.now()}`;
  await sheet.getByLabel("Write a comment").fill(comment);
  await page.keyboard.press("Control+Enter");
  await expect(sheet.getByText(comment)).toBeVisible();

  // An uploaded file joins the list with its Delete button.
  const name = `sheet-upload-${Date.now()}.txt`;
  await sheet.locator('[data-slot="attachment-dropzone"] input[type="file"]').setInputFiles({
    name,
    mimeType: "text/plain",
    buffer: Buffer.from("hello from the sheet"),
  });
  await expect(sheet.getByRole("button", { name: `Delete ${name}` })).toBeVisible();

  // Two description saves in a row: the second must not report a conflict.
  const edit = sheet.getByRole("button", { name: "Edit", exact: true });
  for (const word of ["first", "second"]) {
    await edit.click();
    await sheet.locator(".ProseMirror").click();
    await page.keyboard.type(` ${word}`);
    await sheet.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Description saved").last()).toBeVisible();
    await expect(edit).toBeVisible();
  }
  await expect(page.getByText(/changed while you were editing/)).toHaveCount(0);
});

test("a file dropped on the attachment box is uploaded once, and one dropped elsewhere once (4)", async ({ page }) => {
  await openIssuePage(page, `Drop twice ${Date.now()}`);

  const onBox = `drop-box-${Date.now()}.txt`;
  await dropTextFile(page, '[data-slot="attachment-dropzone"]', onBox);
  await expect(page.getByRole("button", { name: `Delete ${onBox}` })).toHaveCount(1);

  const elsewhere = `drop-page-${Date.now()}.txt`;
  await dropTextFile(page, "h2:has-text('Attachments')", elsewhere);
  await expect(page.getByRole("button", { name: `Delete ${elsewhere}` })).toHaveCount(1);

  // Give a duplicate upload time to show up before trusting the counts.
  await page.waitForTimeout(1500);
  await expect(page.getByRole("button", { name: `Delete ${onBox}` })).toHaveCount(1);
  await expect(page.getByRole("button", { name: `Delete ${elsewhere}` })).toHaveCount(1);
});

test("the create dialog keeps the description draft across Esc and a reload (5)", async ({ page }) => {
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("c");
  const dialog = page.getByRole("dialog", { name: /New issue in/ });
  await dialog.waitFor({ state: "visible" });

  const title = `Draft ${Date.now()}`;
  const body = `draft body ${Date.now()}`;
  await dialog.getByLabel("Summary").fill(title);
  await dialog.locator(".ProseMirror").click();
  await page.keyboard.type(body);

  // Esc closes the dialog and keeps the draft.
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await page.keyboard.press("c");
  await dialog.waitFor({ state: "visible" });
  await expect(dialog.getByLabel("Summary")).toHaveValue(title);
  await expect(dialog.locator(".ProseMirror")).toContainText(body);

  // A reload with the dialog still open keeps it too (the draft is written on change).
  await page.waitForTimeout(900);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("c");
  await dialog.waitFor({ state: "visible" });
  await expect(dialog.getByLabel("Summary")).toHaveValue(title);
  await expect(dialog.locator(".ProseMirror")).toContainText(body);
});

test("the create dialog stages pasted and dropped files and attaches them on create (6)", async ({ page }) => {
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("c");
  const dialog = page.getByRole("dialog", { name: /New issue in/ });
  await dialog.waitFor({ state: "visible" });
  await dialog.getByLabel("Summary").fill(`Staged files ${Date.now()}`);

  await dialog.locator(".ProseMirror").click();
  await pasteImage(page, '[data-slot="create-issue-dialog"] .ProseMirror');
  await expect(dialog.getByText(/screenshot-.*\.png/)).toBeVisible();

  const dropped = `staged-drop-${Date.now()}.txt`;
  await dropTextFile(page, '[data-slot="create-issue-dialog"]', dropped);
  await expect(dialog.getByText(dropped)).toBeVisible();

  await dialog.getByRole("button", { name: "Create issue" }).click();
  await dialog.waitFor({ state: "hidden" });
  const toast = (await page.getByText(/DEMO-\d+ created/).textContent()) ?? "";
  const key = toast.match(/DEMO-\d+/)?.[0];
  if (!key) throw new Error(`No issue key in "${toast}"`);

  await page.goto(`/w/demo/issues/${key}`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: `Delete ${dropped}` })).toBeVisible();
  await expect(page.getByRole("button", { name: /Delete screenshot-.*\.png/ })).toBeVisible();
});

test("shows each of Status, Assignee and Priority once on a phone and on a desktop (8)", async ({ page }) => {
  const key = await createIssueWithKeyboard(page, `Pickers once ${Date.now()}`);
  for (const size of [
    { width: 390, height: 844 },
    { width: 1280, height: 900 },
  ]) {
    await page.setViewportSize(size);
    await page.goto(`/w/demo/issues/${key}`);
    await page.waitForLoadState("networkidle");
    for (const label of ["Status", "Assignee", "Priority"]) {
      await expect(page.getByText(label, { exact: true }).locator("visible=true")).toHaveCount(1);
    }
  }
});
