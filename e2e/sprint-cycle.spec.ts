import { expect, test } from "playwright/test";
import { clearActiveSprints, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await clearActiveSprints();
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/**
 * The sprint acceptance path: plan a sprint, start it, put an issue in it, complete
 * it and watch the unfinished issue roll back to the backlog.
 */
test("plans, starts and completes a sprint", async ({ page }) => {
  const stamp = Date.now();
  const name = `Cycle ${stamp}`;

  await page.goto("/w/demo/p/DEMO/sprints");
  await page.waitForLoadState("networkidle");

  // Plan.
  await page.getByRole("button", { name: "Create sprint" }).first().click();
  const createDialog = page.getByRole("dialog");
  await createDialog.getByLabel("Name").fill(name);
  await createDialog.getByRole("button", { name: "Create sprint" }).click();
  await expect(createDialog).toBeHidden();

  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("To do");

  // Start it from its row.
  await row.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByText(`${name} started`)).toBeVisible();
  await expect(row).toContainText("In progress");

  // Put an issue in it through the create dialog's sprint picker.
  await page.getByRole("button", { name: "+ Create" }).click();
  const issueDialog = page.getByRole("dialog", { name: /New issue in/ });
  const summary = `Rolled over ${stamp}`;
  await issueDialog.getByLabel("Summary").fill(summary);
  await issueDialog.getByRole("button", { name: /Sprint: none/i }).click();
  await page.getByRole("menuitemradio", { name }).click();
  await issueDialog.getByRole("button", { name: "Create issue" }).click();
  await expect(issueDialog).toBeHidden();
  await expect(page.getByText(/DEMO-\d+ created/)).toBeVisible();

  // Complete it from the board header.
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Complete sprint" }).click();
  const completeDialog = page.getByRole("dialog");
  await expect(completeDialog).toContainText(name);
  await completeDialog.getByRole("button", { name: "Complete sprint" }).click();
  await expect(page.getByText(new RegExp(`${name} completed`))).toBeVisible();

  // The sprint is finished, and the unfinished issue is back in the backlog.
  await page.goto("/w/demo/p/DEMO/sprints");
  await page.waitForLoadState("networkidle");
  const finished = page.getByRole("row").filter({ hasText: name });
  await expect(finished).toContainText("Done");
  await expect(finished.getByRole("link", { name: "Report" })).toBeVisible();

  await page.goto("/w/demo/p/DEMO/backlog");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(summary)).toBeVisible();
});
