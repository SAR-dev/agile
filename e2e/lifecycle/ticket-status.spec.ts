import { expect, type Page, test } from "playwright/test";
import { createTicketWithKeyboard, gotoReady, signIn } from "../helpers";

const TYPES_URL = "/w/demo/settings/types";
const WORKFLOWS_URL = "/w/demo/settings/workflows";
const PROJECT_SETTINGS_URL = "/w/demo/p/DEMO/settings?tab=workflow";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

async function choose(page: Page, field: RegExp, option: string): Promise<void> {
  const matcher = new RegExp(`\\b${option}\\b`);
  // Reopen-and-retry: live SSE refreshes can remount the open menu mid-click
  // under load, detaching the item; a fresh open usually settles immediately.
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await page.getByRole("button", { name: field }).first().click();
      const target = page
        .getByRole("menuitemradio", { name: matcher })
        .or(page.getByRole("option", { name: matcher }))
        .first();
      await target.scrollIntoViewIfNeeded();
      await target.click({ timeout: 10_000 });
      return;
    } catch {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      if (attempt === 3) throw new Error(`choose(${field}, ${option}) failed after retries`);
    }
  }
}

async function pickOption(page: Page, selector: string, option: string): Promise<void> {
  await page.locator(selector).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** A new workflow starts open; this leaves To do → In progress as its only move. */
async function createGatedWorkflow(page: Page, name: string): Promise<void> {
  await gotoReady(page, WORKFLOWS_URL);
  await page.getByRole("button", { name: "Create workflow" }).click();
  await page.getByRole("dialog", { name: "Create workflow" }).locator("#workflow-new").fill(name);
  await page.getByRole("dialog", { name: "Create workflow" }).getByRole("button", { name: "Create workflow" }).click();
  await expect(page.locator("#workflow-name")).toHaveValue(name);
  const open = page.getByRole("switch", { name: "Allow from any status", checked: true });
  const count = await open.count();
  for (let i = 0; i < count; i += 1) {
    await open.first().click();
    await expect(open).toHaveCount(count - i - 1);
  }
  const fromTodo = page.getByRole("group", { name: "Statuses that To do can move to" });
  await fromTodo.getByRole("button", { name: "In progress" }).click();
  await saveWorkflow(page);
}

async function saveWorkflow(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Save workflow" }).click();
  await expect(page.getByText("Workflow saved")).toBeVisible();
}

async function assignToType(page: Page, typeName: string, workflowName: string): Promise<void> {
  await gotoReady(page, PROJECT_SETTINGS_URL);
  await page.getByLabel(typeName, { exact: true }).click();
  await page.getByRole("option", { name: workflowName, exact: true }).click();
  await expect(page.getByText("Workflow updated")).toBeVisible();
}

/** Best-effort cleanup: the type goes back to the project's choice. */
async function unassign(page: Page, typeName: string): Promise<void> {
  try {
    await assignToType(page, typeName, "Same as all types");
  } catch {
    // A unique gated type left configured harms no other spec.
  }
}

const statusButton = (page: Page) => page.getByRole("button", { name: /^Status:/ }).first();

test("D2: a workflow assigned to a type blocks illegal moves and required-field moves until satisfied", async ({ page }) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  const typeName = `Gated ${stamp}`;
  try {
    // Isolated fresh type: configuring seeded types would break every other spec.
    await gotoReady(page, TYPES_URL);
    await page.getByRole("button", { name: "Add type" }).first().click();
    const typeDialog = page.getByRole("dialog", { name: "Add type" });
    await typeDialog.locator("#new-type-name").fill(typeName);
    await typeDialog.getByRole("button", { name: "Add type" }).click();
    await expect(page.getByText("Ticket type created")).toBeVisible();

    await createGatedWorkflow(page, typeName);
    await assignToType(page, typeName, typeName);

    const key = await createTicketWithKeyboard(page, `Gated probe ${stamp}`);
    await gotoReady(page, `/w/demo/tickets/${key}`);
    await choose(page, /^Type:/, typeName);
    await expect(page.getByRole("button", { name: /^Type:/ }).first()).toContainText(typeName);

    // Illegal edge To do -> Done is not offered.
    await page
      .getByRole("button", { name: /^Status:/ })
      .first()
      .click();
    await expect(page.getByRole("menuitemradio", { name: /In progress/ })).toBeVisible();
    await expect(page.getByRole("menuitemradio", { name: /\bDone\b/ })).toHaveCount(0);
    await page.keyboard.press("Escape");

    // The one legal edge works.
    await choose(page, /^Status:/, "In progress");
    await expect(statusButton(page)).toContainText("In progress");

    // Require an assignee on To do -> In progress, then prove the gate.
    await gotoReady(page, WORKFLOWS_URL);
    await pickOption(page, "#workflow-select", typeName);
    await page.getByRole("button", { name: "Add condition to To do → In progress" }).click();
    const conditions = page.getByRole("dialog", { name: "To do → In progress" });
    await conditions.getByRole("checkbox", { name: "Assignee", exact: true }).last().click();
    await conditions.getByRole("button", { name: "Apply" }).click();
    await saveWorkflow(page);

    const key2 = await createTicketWithKeyboard(page, `Gated required ${stamp}`);
    await gotoReady(page, `/w/demo/tickets/${key2}`);
    await choose(page, /^Type:/, typeName);
    await choose(page, /^Status:/, "In progress");
    const dialog = page.getByRole("dialog", { name: "Fill in required fields" });
    await expect(dialog).toBeVisible();

    // Filling the assignee in the dialog saves it and makes the move.
    await dialog.getByRole("combobox", { name: "Assignee" }).click();
    await page.getByRole("option", { name: /Demo Member/ }).click();
    await dialog.getByRole("button", { name: "Save and move" }).click();
    await expect(statusButton(page)).toContainText("In progress");
  } finally {
    await unassign(page, typeName);
  }
});
