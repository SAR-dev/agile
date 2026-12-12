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
  await page.getByRole("button", { name: "Create Issue", exact: true }).click();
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

test("completing a sprint moves unfinished issues to the chosen next sprint and the report shows counts", async ({ page }) => {
  const stamp = Date.now();
  const current = `Current ${stamp}`;
  const next = `Next ${stamp}`;

  await page.goto("/w/demo/p/DEMO/sprints");
  await page.waitForLoadState("networkidle");

  // Plan both sprints, then start the current one.
  for (const name of [current, next]) {
    await page.getByRole("button", { name: "Create sprint" }).first().click();
    const createDialog = page.getByRole("dialog");
    await createDialog.getByLabel("Name").fill(name);
    await createDialog.getByRole("button", { name: "Create sprint" }).click();
    await expect(createDialog).toBeHidden();
  }
  await page.getByRole("row").filter({ hasText: current }).getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByText(`${current} started`)).toBeVisible();

  // Two issues in the active sprint; the create dialog's sprint picker puts them there.
  async function createInCurrentSprint(summary: string): Promise<string> {
    await page.getByRole("button", { name: "Create Issue", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: /New issue in/ });
    await dialog.getByLabel("Summary").fill(summary);
    await dialog.getByRole("button", { name: /Sprint: none/i }).click();
    await page.getByRole("menuitemradio", { name: current }).click();
    await dialog.getByRole("button", { name: "Create issue" }).click();
    await expect(dialog).toBeHidden();
    const toast = page.getByText(/DEMO-\d+ created/).last();
    await expect(toast).toBeVisible();
    return ((await toast.textContent()) ?? "").match(/DEMO-\d+/)?.[0] ?? "";
  }
  const doneKey = await createInCurrentSprint(`Finishes ${stamp}`);
  await createInCurrentSprint(`Carries ${stamp}`);

  // Mark the first issue done through its fields column.
  await page.goto(`/w/demo/issues/${doneKey}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /^Status:/ }).click();
  await page.getByRole("menuitemradio", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Status: Done" })).toBeVisible();

  // Complete the sprint, moving unfinished issues to the planned next sprint.
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Complete sprint" }).click();
  const completeDialog = page.getByRole("dialog");
  await expect(completeDialog).toContainText(`Complete ${current}?`);
  await completeDialog.getByLabel("Move incomplete issues to", { exact: true }).click();
  await page.getByRole("option", { name: "Next sprint" }).click();
  await completeDialog.getByLabel("Move unfinished issues to", { exact: true }).click();
  await page.getByRole("option", { name: next }).click();
  await completeDialog.getByRole("button", { name: "Complete sprint" }).click();
  await expect(page.getByText(`${current} completed · 1 done, 1 moved`)).toBeVisible();

  // The report splits the sprint into completed and not completed with counts.
  // History-based (A1): scope is both issues that ever belonged, so the carried
  // issue still appears under Not completed even though it moved to Next.
  await page.goto("/w/demo/p/DEMO/sprints");
  await page.waitForLoadState("networkidle");
  await page.getByRole("row").filter({ hasText: current }).getByRole("link", { name: "Report" }).click();
  await page.waitForURL(/\/sprints\//);
  await expect(page.getByText("of 2 in sprint")).toBeVisible();
  await expect(page.getByText(`Finishes ${stamp}`).first()).toBeVisible();
  await expect(page.getByText(`Carries ${stamp}`).first()).toBeVisible();

  // Starting the next sprint shows the carried issue on its board.
  await page.goto("/w/demo/p/DEMO/sprints");
  await page.waitForLoadState("networkidle");
  await page.getByRole("row").filter({ hasText: next }).getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByText(`${next} started`)).toBeVisible();
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(`Carries ${stamp}`)).toBeVisible();
});
