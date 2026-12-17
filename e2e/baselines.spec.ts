import { expect, test } from "playwright/test";
import { createIssueWithKeyboard, gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("D4: a baseline snapshot diffs entered and deleted issues, and can be deleted", async ({ page }) => {
  test.setTimeout(150_000);
  const stamp = Date.now();
  const prefix = `Base scope ${stamp}`;
  const alpha = `${prefix} alpha`;
  const beta = `${prefix} beta`;
  const gamma = `${prefix} gamma`;
  const alphaKey = await createIssueWithKeyboard(page, alpha);
  await createIssueWithKeyboard(page, beta);

  const listUrl = `/w/demo/p/DEMO/issues?q=${encodeURIComponent(prefix)}`;
  await gotoReady(page, listUrl);
  await expect(page.getByText(alpha)).toBeVisible();
  await expect(page.getByText(beta)).toBeVisible();

  await page.getByRole("button", { name: "Snapshot baseline" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Baseline name").fill(`Scope ${stamp}`);
  await dialog.getByRole("button", { name: "Snapshot baseline" }).click();
  await expect(page.getByText(new RegExp(`Baseline “Scope ${stamp}” saved \\(2 issues\\)`))).toBeVisible();

  // Mutate the scope: archive alpha, create gamma under the same filter text.
  await gotoReady(page, `/w/demo/issues/${alphaKey}`);
  await page.getByRole("button", { name: "More issue actions" }).click();
  await page.getByRole("menuitem", { name: "Archive issue" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Archive issue" }).click();
  await expect(page.getByText("Issue archived")).toBeVisible();

  await createIssueWithKeyboard(page, gamma);

  await gotoReady(page, "/w/demo/p/DEMO/baselines");
  await page.getByRole("link", { name: `Scope ${stamp}` }).click();
  const diff = page.locator('section[aria-label="Since this snapshot"]');
  await expect(diff).toBeVisible();
  await expect(diff).toContainText("then ·");
  await expect(diff).toContainText(gamma);
  await expect(diff).toContainText(alpha);
  await expect(diff).toContainText("deleted");

  const row = page.locator("div", { has: page.getByRole("link", { name: `Scope ${stamp}` }) }).last();
  await row.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText(new RegExp(`Baseline “Scope ${stamp}” deleted`))).toBeVisible();
  await expect(page.getByRole("link", { name: `Scope ${stamp}` })).toHaveCount(0);
});
