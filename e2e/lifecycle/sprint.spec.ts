import { expect, type Locator, type Page, test } from "playwright/test";
import { clearActiveSprints, createProject, gotoReady, signIn } from "../helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await clearActiveSprints();
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/**
 * The sprint acceptance path: plan a sprint, start it, put an ticket in it, complete
 * it and watch the unfinished ticket roll back to the backlog.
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

  // Put an ticket in it through the create dialog's sprint picker.
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Ticket/ }).click();
  const ticketDialog = page.getByRole("dialog", { name: /New ticket in/ });
  const summary = `Rolled over ${stamp}`;
  await ticketDialog.getByLabel("Summary").fill(summary);
  await ticketDialog.getByRole("button", { name: /Sprint: none/i }).click();
  await page.getByRole("menuitemradio", { name }).click();
  await ticketDialog.getByRole("button", { name: "Create ticket" }).click();
  await expect(ticketDialog).toBeHidden();
  await expect(page.getByText(/DEMO-\d+ created/)).toBeVisible();

  // Complete it from the board header.
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Complete sprint" }).click();
  const completeDialog = page.getByRole("dialog");
  await expect(completeDialog).toContainText(name);
  await completeDialog.getByRole("button", { name: "Complete sprint" }).click();
  await expect(page.getByText(new RegExp(`${name} completed`))).toBeVisible();

  // The sprint is finished, and the unfinished ticket is back in the backlog.
  await page.goto("/w/demo/p/DEMO/sprints");
  await page.waitForLoadState("networkidle");
  const finished = page.getByRole("row").filter({ hasText: name });
  await expect(finished).toContainText("Done");
  await finished.getByRole("button", { name: `Actions for ${name}` }).click();
  await expect(page.getByRole("menuitem", { name: "Report" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/w/demo/p/DEMO/backlog");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(summary)).toBeVisible();
});

test("completing a sprint moves unfinished tickets to the chosen next sprint and the report shows counts", async ({ page }) => {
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

  // Two tickets in the active sprint; the create dialog's sprint picker puts them there.
  async function createInCurrentSprint(summary: string): Promise<string> {
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await page.getByRole("menuitem", { name: /^Ticket/ }).click();
    const dialog = page.getByRole("dialog", { name: /New ticket in/ });
    await dialog.getByLabel("Summary").fill(summary);
    await dialog.getByRole("button", { name: /Sprint: none/i }).click();
    await page.getByRole("menuitemradio", { name: current }).click();
    await dialog.getByRole("button", { name: "Create ticket" }).click();
    await expect(dialog).toBeHidden();
    const toast = page.getByText(/DEMO-\d+ created/).last();
    await expect(toast).toBeVisible();
    return ((await toast.textContent()) ?? "").match(/DEMO-\d+/)?.[0] ?? "";
  }
  const doneKey = await createInCurrentSprint(`Finishes ${stamp}`);
  await createInCurrentSprint(`Carries ${stamp}`);

  // Mark the first ticket done through its fields column.
  await page.goto(`/w/demo/tickets/${doneKey}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /^Status:/ }).click();
  await page.getByRole("menuitemradio", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Status: Done" })).toBeVisible();

  // Complete the sprint, moving unfinished tickets to the planned next sprint.
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Complete sprint" }).click();
  const completeDialog = page.getByRole("dialog");
  await expect(completeDialog).toContainText(`Complete ${current}?`);
  await completeDialog.getByLabel("Move incomplete tickets to", { exact: true }).click();
  await page.getByRole("option", { name: "Next sprint" }).click();
  await completeDialog.getByLabel("Move unfinished tickets to", { exact: true }).click();
  await page.getByRole("option", { name: next }).click();
  await completeDialog.getByRole("button", { name: "Complete sprint" }).click();
  await expect(page.getByText(`${current} completed · 1 done, 1 moved`)).toBeVisible();

  // The report splits the sprint into completed and not completed with counts.
  // History-based (A1): scope is both tickets that ever belonged, so the carried
  // ticket still appears under Not completed even though it moved to Next.
  await page.goto("/w/demo/p/DEMO/sprints");
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("row")
    .filter({ hasText: current })
    .getByRole("button", { name: `Actions for ${current}` })
    .click();
  await page.getByRole("menuitem", { name: "Report" }).click();
  await page.waitForURL(/\/sprints\//);
  await expect(page.getByText("of 2 in sprint")).toBeVisible();
  await expect(page.getByText(`Finishes ${stamp}`).first()).toBeVisible();
  await expect(page.getByText(`Carries ${stamp}`).first()).toBeVisible();

  // Starting the next sprint shows the carried ticket on its board.
  await page.goto("/w/demo/p/DEMO/sprints");
  await page.waitForLoadState("networkidle");
  await page.getByRole("row").filter({ hasText: next }).getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByText(`${next} started`)).toBeVisible();
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(`Carries ${stamp}`)).toBeVisible();
});

/** Plan a sprint in a project of its own; returns the project key and the sprint's table row. */
async function planSprint(page: Page, name: string) {
  const key = await createProject(page);
  await gotoReady(page, `/w/demo/p/${key}/sprints`);
  await page.getByRole("button", { name: "Create sprint" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Create sprint" }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toBeVisible();
  return { key, row };
}

async function confirmDelete(page: Page, row: Locator) {
  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const confirm = page.getByRole("alertdialog");
  const response = page.waitForResponse((r) => r.request().method() === "POST");
  await confirm.getByRole("button", { name: "Delete sprint" }).click();
  await response;
  return confirm;
}

test("LS1: an empty planned sprint can be deleted", async ({ page }) => {
  const name = `Delete me ${Date.now()}`;
  const { row } = await planSprint(page, name);

  await confirmDelete(page, row);
  await expect(page.getByText("Sprint deleted")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Create sprint" }).first()).toBeVisible();
  await expect(row).toHaveCount(0);
});

test("LS2: a planned sprint that holds a ticket is not deleted", async ({ page }) => {
  const stamp = Date.now();
  const name = `Keep me ${stamp}`;
  const summary = `Held ticket ${stamp}`;
  const { key, row } = await planSprint(page, name);

  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Ticket/ }).click();
  const ticketDialog = page.getByRole("dialog", { name: /New ticket in/ });
  await ticketDialog.getByLabel("Summary").fill(summary);
  await ticketDialog.getByRole("button", { name: /Sprint: none/i }).click();
  await page.getByRole("menuitemradio", { name }).click();
  await ticketDialog.getByRole("button", { name: "Create ticket" }).click();
  await expect(ticketDialog).toBeHidden();

  // The confirmation stays open: the delete was refused.
  const confirm = await confirmDelete(page, row);
  await expect(confirm.getByRole("button", { name: "Delete sprint" })).toBeEnabled();
  await expect(page.getByText("Sprint deleted")).toHaveCount(0);

  await page.reload();
  await expect(row).toBeVisible();
  await gotoReady(page, `/w/demo/p/${key}/backlog`);
  await expect(page.getByText(summary)).toBeVisible();
});
