import { expect, test } from "playwright/test";
import { createTicketWithKeyboard, gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("log time on an ticket, see the total, and delete the entry", async ({ page }) => {
  const stamp = Date.now();
  const key = await createTicketWithKeyboard(page, `Time log ${stamp}`);
  await gotoReady(page, `/w/demo/tickets/${key}`);

  await page.getByRole("button", { name: "Time tracking" }).click();
  // The form lives behind the section's own add button now.
  await page.getByRole("button", { name: "Log time" }).first().click();
  const form = page.locator('[data-slot="worklog-form"]');
  await form.getByLabel("Time spent").fill("90");
  await form.getByLabel("Comment (optional)").fill("pairing session");
  await form.getByRole("button", { name: "Log time" }).click();

  await expect(page.getByText("pairing session")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("Spent 1h 30m")).toBeVisible();

  await page.getByRole("button", { name: "Delete time entry" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete time entry" }).click();
  await expect(page.getByText("pairing session")).toBeHidden();

  await page.reload();
  await page.waitForLoadState("load");
  await expect(page.getByText("pairing session")).toHaveCount(0);
});
