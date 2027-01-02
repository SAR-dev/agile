import { expect, type Page, test } from "playwright/test";
import { gotoReady, newProjectKey, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

async function createScratchProject(page: Page, name: string, key: string): Promise<void> {
  await gotoReady(page, "/w/demo/projects");
  await page.getByRole("button", { name: "Create project" }).click();
  const dialog = page.getByRole("dialog", { name: "Create project" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Key").fill(key);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Project created")).toBeVisible();
}

type TemplateInput = {
  name: string;
  type?: string;
  title?: string;
  description?: string;
  checklist?: string;
  subtasks?: string;
  isDefault?: boolean;
};

/** Creates a template via the project-settings dialog (Templates tab). */
async function createTemplate(page: Page, projectKey: string, input: TemplateInput): Promise<void> {
  await gotoReady(page, `/w/demo/p/${projectKey}/settings?tab=templates`);
  await page.getByRole("button", { name: "Add template" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Template name").fill(input.name);
  if (input.type) {
    await dialog.locator("#ticket-template-type").click();
    await page.getByRole("option", { name: input.type, exact: true }).click();
  }
  if (input.title !== undefined) await dialog.getByLabel("Prefilled title (optional)").fill(input.title);
  if (input.description !== undefined) await dialog.getByLabel("Description").fill(input.description);
  if (input.checklist !== undefined) await dialog.getByLabel("Checklist (one item per line)").fill(input.checklist);
  if (input.subtasks !== undefined) await dialog.getByLabel("Subtasks (one title per line)").fill(input.subtasks);
  if (input.isDefault) await dialog.locator("#ticket-template-default").click();
  await dialog.getByRole("button", { name: "Add template" }).click();
  await expect(page.getByText("Template created")).toBeVisible();
  await expect(page.getByText(input.name, { exact: true }).first()).toBeVisible();
}

/** Opens the create-ticket dialog on a scratch project's board; returns the dialog. */
async function openCreateDialog(page: Page, projectKey: string): Promise<import("playwright/test").Locator> {
  await gotoReady(page, `/w/demo/p/${projectKey}/board`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.keyboard.press("c");
  const dialog = page.getByRole("dialog", { name: /New ticket in/ });
  try {
    await dialog.waitFor({ state: "visible", timeout: 8_000 });
  } catch {
    await page
      .getByRole("button", { name: /\+ Create/ })
      .first()
      .click();
    await dialog.waitFor({ state: "visible" });
  }
  return dialog;
}

test("B3: a per-type default template prefills the create dialog and merges checklist/subtasks on create", async ({ page }) => {
  test.setTimeout(150_000);
  const stamp = Date.now();
  const key = newProjectKey("T");
  await createScratchProject(page, `T${stamp.toString(36).slice(-8)}`, key);
  const templateTitle = `Template title ${stamp}`;
  await createTemplate(page, key, {
    name: `Default task ${stamp}`,
    type: "Task",
    title: templateTitle,
    description: `Template description ${stamp}`,
    checklist: `[ ] First step ${stamp}\n[x] Done step`,
    subtasks: `Sub one ${stamp}\nSub two ${stamp}`,
    isDefault: true,
  });
  const templateRow = page.locator("div", { hasText: `Default task ${stamp}` }).last();
  await expect(templateRow).toContainText("Default");

  // The default applies itself in the create dialog (until picked manually).
  const dialog = await openCreateDialog(page, key);
  await expect(dialog.getByLabel("Summary")).toHaveValue(templateTitle);
  await dialog.getByRole("button", { name: "Create ticket" }).click();
  await dialog.waitFor({ state: "hidden" });
  const toast = page.getByText(new RegExp(`${key}-\\d+ created`));
  await expect(toast).toBeVisible();
  const ticketKey = new RegExp(`${key}-\\d+`).exec((await toast.textContent()) ?? "")?.[0] ?? "";
  expect(ticketKey).toBeTruthy();

  await gotoReady(page, `/w/demo/tickets/${ticketKey}`);
  await expect(page.getByRole("heading", { name: templateTitle })).toBeVisible();
  await expect(page.getByText(`Template description ${stamp}`)).toBeVisible();
  const checklist = page.locator('section[aria-label="Checklist"]');
  // The done/total count sits in the section header, not inside the body.
  await expect(page.getByRole("button", { name: /^Checklist/ })).toContainText("1/2");
  await expect(checklist).toContainText(`First step ${stamp}`);
  await expect(checklist).toContainText("Done step");
  const children = page.locator('[data-slot="child-tickets"]');
  await expect(children).toContainText(`Sub one ${stamp}`);
  await expect(children).toContainText(`Sub two ${stamp}`);
});

test("B3/B4: a manually picked template prefills type and title; repeats can be created, paused, resumed and deleted", async ({ page }) => {
  test.setTimeout(150_000);
  const stamp = Date.now();
  const key = newProjectKey("R");
  await createScratchProject(page, `R${stamp.toString(36).slice(-8)}`, key);
  await createTemplate(page, key, {
    name: `Bug report ${stamp}`,
    type: "Bug",
    title: `Bug title ${stamp}`,
  });

  // Manual pick: switch the dialog type is not needed — picking applies type+title.
  const dialog = await openCreateDialog(page, key);
  const templateSelect = dialog.locator("button[id$='-template']").first();
  await templateSelect.click();
  await page.getByRole("option", { name: new RegExp(`Bug report ${stamp}`) }).click();
  await expect(dialog.getByLabel("Summary")).toHaveValue(`Bug title ${stamp}`);
  await dialog
    .getByRole("button", { name: "Cancel" })
    .first()
    .click()
    .catch(() => undefined);
  await page.keyboard.press("Escape");

  // Recurring traces on the template row.
  await gotoReady(page, `/w/demo/p/${key}/settings?tab=templates`);
  const row = page.locator("div", { hasText: `Bug report ${stamp}` }).last();
  await row.getByRole("button", { name: "Repeat…" }).click();
  const repeatDialog = page.getByRole("dialog", { name: new RegExp(`Repeat “Bug report ${stamp}”`) });
  await expect(repeatDialog.getByText("Next runs")).toBeVisible();
  await repeatDialog.getByLabel("Cadence").click();
  await page.getByRole("option", { name: "Daily" }).click();
  await repeatDialog.getByRole("button", { name: "Create repeat" }).click();
  await expect(page.getByText("Repeat created")).toBeVisible();
  await expect(row).toContainText(/Next run/);

  await row.getByRole("button", { name: "Pause" }).click();
  await expect(row).toContainText("Paused");
  await row.getByRole("button", { name: "Resume" }).click();
  await expect(row).toContainText(/Next run/);
  await row.getByRole("button", { name: "Delete repeat" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete repeat" }).click();
  await expect(page.getByText("Repeat deleted")).toBeVisible();
  await expect(row.getByRole("button", { name: "Repeat…" })).toBeVisible();
});
