import { expect, test } from "playwright/test";
import { createTicketWithKeyboard, signIn } from "../helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

// Ticket creation and description formatting are covered by lifecycle/ticket.spec.ts;
// this file keeps the single upload path that differs from the drop tests.

test("uploads one file with the picker", async ({ page }) => {
  const key = await createTicketWithKeyboard(page, `Upload ${Date.now()}`);
  await page.goto(`/w/demo/tickets/${key}`);
  // The file input's handler only exists once the page has hydrated.
  await page.waitForLoadState("networkidle");

  const name = `e2e-upload-${Date.now()}.txt`;
  // The first file input on the page belongs to the description editor; ask the
  // Attachments section for its own dropzone first.
  await page.getByRole("button", { name: "Add attachment" }).first().click();
  await page.locator('[data-slot="attachment-dropzone"] input[type="file"]').setInputFiles({
    name,
    mimeType: "text/plain",
    buffer: Buffer.from("hello from the end-to-end test"),
  });

  await expect(page.getByText(name)).toBeVisible();
  await expect(page.getByText("Uploaded").first()).toBeVisible();
  await expect(page.getByRole("button", { name: `Delete ${name}` })).toBeVisible();
});
