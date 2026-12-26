import { expect, test } from "playwright/test";
import { clearRateLimits, configureAiSettings, resetAiSettings } from "./fixtures";
import { createTicketWithKeyboard, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await clearRateLimits("ai:");
  await resetAiSettings();
  await configureAiSettings("demo", { enabled: true });
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test.afterEach(async () => {
  await resetAiSettings();
});

test("an AI draft can be generated against the workspace server, inserted and saved", async ({ page }) => {
  const title = `AI assist ${Date.now()}`;
  const key = await createTicketWithKeyboard(page, title);
  await page.goto(`/w/demo/tickets/${key}`);
  await page.waitForLoadState("networkidle");

  // The toolbar only exists in edit mode.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "AI draft" }).click();

  const dialog = page.getByRole("dialog", { name: "AI draft" });
  await dialog.getByRole("button", { name: "Generate draft" }).click();
  // The mock provider echoes the prompt it received, which starts with the ticket key.
  await expect(dialog.getByText(`Mock draft for: Ticket: ${key}`)).toBeVisible();

  await dialog.getByRole("button", { name: "Insert below" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Save", exact: true }).click();
  // The draft text can appear in more than one place (editor and preview), so take the first match.
  await expect(page.getByText(`Mock draft for: Ticket: ${key}`).first()).toBeVisible();

  await page.reload();
  await expect(page.getByText(`Mock draft for: Ticket: ${key}`).first()).toBeVisible();
});
