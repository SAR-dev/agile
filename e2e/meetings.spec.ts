import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("meetings: create a meeting with an agenda page, add an action item and convert it to an issue", async ({ page }) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  const title = `Weekly sync ${stamp}`;
  const itemLabel = `Follow up ${stamp}`;

  await gotoReady(page, "/w/demo/p/DEMO/meetings");
  await page.getByRole("button", { name: "New meeting" }).click();
  const dialog = page.locator('[data-slot="meeting-create-dialog"]');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Title").fill(title);
  const today = new Date();
  const iso = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, "0")}-${String(today.getUTCDate()).padStart(2, "0")}`;
  // The date field defaults to today.
  await expect(dialog.locator('input[type="date"]')).toHaveValue(iso);
  await dialog.locator('input[type="date"]').fill(iso);
  await dialog.getByLabel("Agenda space").selectOption("DOCS");
  await dialog.getByRole("button", { name: "Create meeting" }).click();

  // Lands on the detail page; the agenda wiki page was created with the title.
  await expect(page).toHaveURL(/\/w\/demo\/p\/DEMO\/meetings\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("link", { name: "Open agenda" })).toBeVisible();
  await expect(page.getByText(title).first()).toBeVisible();

  // Outcomes save round-trips through the editor.
  await page.getByRole("textbox", { name: "Outcomes" }).fill(`Decided ${stamp}`);
  await page.getByRole("button", { name: "Save outcomes" }).click();
  await expect(page.getByText("Outcomes saved")).toBeVisible();

  // Title editing round-trips through the detail edit form.
  await page.getByLabel("Title").fill(`${title} updated`);
  await page.getByRole("button", { name: "Save meeting" }).click();
  await expect(page.getByText("Meeting updated")).toBeVisible();
  await expect(page.getByText(`${title} updated`).first()).toBeVisible();

  // Action item → one-click issue conversion stamps the new key chip.
  await page.getByPlaceholder("New action item").fill(itemLabel);
  await page.getByRole("button", { name: "Add item" }).click();
  const row = page.locator('[data-slot="action-item-row"]', { hasText: itemLabel });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Create issue" }).click();
  await expect(page.getByText("Issue created")).toBeVisible();
  await expect(row.getByText("Created")).toBeVisible();
  await expect(row.locator('[data-slot="issue-chip"]')).toBeVisible();
});
