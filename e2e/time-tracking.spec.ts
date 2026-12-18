import { expect, test } from "playwright/test";
import { createIssueWithKeyboard, gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("log time on an issue, see the total, and delete the entry", async ({ page }) => {
  const stamp = Date.now();
  const key = await createIssueWithKeyboard(page, `Time log ${stamp}`);
  await gotoReady(page, `/w/demo/issues/${key}`);

  await expect(page.getByText("No time logged yet.")).toBeVisible();
  await page.getByRole("button", { name: "Log time" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Minutes").fill("90");
  await dialog.getByLabel("Comment (optional)").fill("pairing session");
  await dialog.getByRole("button", { name: "Log time" }).click();

  await expect(page.getByText("pairing session")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("Spent 1h 30m")).toBeVisible();

  await page.getByRole("button", { name: "Delete time entry" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete time entry" }).click();
  await expect(page.getByText("pairing session")).toBeHidden();

  await page.reload();
  await page.waitForLoadState("load");
  await expect(page.getByText("No time logged yet.")).toBeVisible();
});
