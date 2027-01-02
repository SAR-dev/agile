import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "playwright/test";
import { createTicketWithKeyboard, gotoReady, newProjectKey, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

async function choose(page: Page, field: RegExp, option: string): Promise<void> {
  await page.getByRole("button", { name: field }).first().click();
  const matcher = new RegExp(`\\b${option}\\b`);
  const target = page
    .getByRole("menuitemradio", { name: matcher })
    .or(page.getByRole("option", { name: matcher }))
    .first();
  await target.scrollIntoViewIfNeeded();
  await target.click();
}

test("B11: checklist add, toggle, move, edit and remove persist across reload", async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  const key = await createTicketWithKeyboard(page, `Checklist probe ${stamp}`);
  await gotoReady(page, `/w/demo/tickets/${key}`);

  // A new ticket has no items, so the Checklist section starts folded: open it from its header,
  // then ask for the add form (the empty body renders nothing on its own).
  await page.getByRole("button", { name: /^Checklist/, expanded: false }).click();
  await page
    .locator('[data-slot="collapsible-section"]')
    .filter({ hasText: "Checklist" })
    .locator("button[aria-controls] + button")
    .click();
  const section = page.locator('section[aria-label="Checklist"]');
  await expect(section).toBeVisible();
  const addInput = section.getByPlaceholder("Add an item…");

  const stepOne = `Step one ${stamp}`;
  const stepTwo = `Step two ${stamp}`;
  await addInput.fill(stepOne);
  await addInput.press("Enter");
  await expect(page.getByText("Checklist item added").first()).toBeVisible();
  await addInput.fill(stepTwo);
  await addInput.press("Enter");
  await expect(page.getByText("Checklist item added").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Checklist/ })).toContainText("0/2");

  await section.getByRole("checkbox", { name: stepOne }).click();
  await expect(page.getByRole("button", { name: /^Checklist/ })).toContainText("1/2");

  // Move the first item down; order flips.
  await section.locator("li").first().getByRole("button", { name: "Move item down" }).click();
  await expect
    .poll(async () => section.locator("li label").allTextContents())
    .toEqual([expect.stringContaining(stepTwo), expect.stringContaining(stepOne)]);

  // Rename the (now second) first step via double-click edit. Wait out the
  // busy flag from the move write first: while busy, edits are ignored.
  await expect(section.locator("li").first().getByRole("button", { name: "Remove item" })).toBeEnabled();
  const renamed = `Step one renamed ${stamp}`;
  await section.locator("li label").nth(1).dblclick();
  const edit = section.getByRole("textbox", { name: "Edit item" });
  await expect(edit).toBeVisible();
  await edit.fill(renamed);
  await edit.press("Enter");
  await expect(section.locator("li label").nth(1)).toContainText(renamed);

  await section.locator("li", { hasText: stepTwo }).getByRole("button", { name: "Remove item" }).click();
  await expect(page.getByText("Checklist item removed")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Checklist/ })).toContainText("1/1");

  await gotoReady(page, `/w/demo/tickets/${key}`);
  const reloaded = page.locator('section[aria-label="Checklist"]');
  await expect(reloaded).toContainText(renamed);
  await expect(page.getByRole("button", { name: /^Checklist/ })).toContainText("1/1");
});

test("A12a: clone resets status, skips comments and links back; archived tickets restore from Trash", async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  const title = `Clone source ${stamp}`;
  const key = await createTicketWithKeyboard(page, title);
  await gotoReady(page, `/w/demo/tickets/${key}`);
  await choose(page, /^Priority:/, "High");
  await choose(page, /^Status:/, "In progress");
  await expect(page.getByRole("button", { name: /^Status: In progress/ }).first()).toBeVisible();
  await page.getByLabel("Write a comment").fill(`source-only-${stamp}`);
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText(`source-only-${stamp}`)).toBeVisible();

  await page.getByRole("button", { name: "More ticket actions" }).click();
  await page.getByRole("menuitem", { name: "Clone ticket" }).click();
  await expect(page.getByText("Ticket cloned")).toBeVisible();
  // The toast fires just before router.push to the clone; wait for the URL to leave the source.
  await expect.poll(() => /\/tickets\/(DEMO-\d+)$/.exec(page.url())?.[1]).not.toBe(key);
  const cloneKey = /DEMO-\d+/.exec(page.url())?.[0] ?? "";
  expect(cloneKey).toBeTruthy();
  expect(cloneKey).not.toBe(key);

  await expect(page.getByRole("button", { name: /^Priority: High/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Status:/ }).first()).toContainText("To do");
  // Comments are not copied; the comments block must be loaded for this to mean anything.
  await expect(page.getByLabel("Write a comment").first()).toBeVisible();
  // Scope to the rendered thread: the previous page's RSC payload stays in the
  // document as script text, so a bare getByText would still match it.
  await expect(page.getByRole("tabpanel", { name: "Comments" }).getByText(`source-only-${stamp}`)).toHaveCount(0);
  const linked = page.locator('[data-slot="linked-tickets"]').first();
  await expect(linked).toContainText(key);

  // Archive the source, restore it from Trash.
  await gotoReady(page, `/w/demo/tickets/${key}`);
  await page.getByRole("button", { name: "More ticket actions" }).click();
  await page.getByRole("menuitem", { name: "Archive ticket" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Archive ticket" }).click();
  await expect(page.getByText("Ticket archived")).toBeVisible();

  await gotoReady(page, "/w/demo/p/DEMO/tickets?deleted=1");
  await expect(page.getByRole("heading", { name: "Trash" })).toBeVisible();
  const trashRow = page.locator("div", { hasText: title }).filter({ hasText: key }).last();
  await expect(trashRow).toBeVisible();
  await trashRow.getByRole("button", { name: "Restore" }).click();
  await expect.poll(async () => page.getByText(title).count()).toBe(0);

  await gotoReady(page, `/w/demo/tickets/${key}`);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
});

test("A12b: moving an ticket to another project renumbers it and clears its sprint", async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  const targetKey = newProjectKey("M");
  const targetName = `M${stamp.toString(36).slice(-8)}`;

  await gotoReady(page, "/w/demo/projects");
  await page.getByRole("button", { name: "Create project" }).click();
  const dialog = page.getByRole("dialog", { name: "Create project" });
  await dialog.getByLabel("Name").fill(targetName);
  await dialog.getByLabel("Key").fill(targetKey);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Project created")).toBeVisible();

  const title = `Move me ${stamp}`;
  const key = await createTicketWithKeyboard(page, title);
  await gotoReady(page, `/w/demo/tickets/${key}`);
  await page
    .getByRole("button", { name: /^Sprint:/ })
    .first()
    .click();
  await page.getByRole("menuitemradio", { name: /Demo Sprint 1/ }).click();
  await expect(page.getByRole("button", { name: /^Sprint: Demo Sprint 1/ }).first()).toBeVisible();

  await page.getByRole("button", { name: "More ticket actions" }).click();
  await page.getByRole("menuitem", { name: "Move to project…" }).click();
  const moveDialog = page.getByRole("dialog", { name: "Move to project…" });
  await moveDialog.locator("#move-target-project").click();
  // Project options are listed as KEY-Name now.
  const option = page.getByRole("option", { name: `${targetKey}-${targetName}` });
  await expect(option).toBeVisible();
  await option.click();
  await moveDialog.getByRole("button", { name: "Move ticket" }).click();

  await expect(page.getByText(new RegExp(`Moved to ${targetKey}-\\d+`))).toBeVisible();
  // The toast fires just before the router push to the new key.
  await expect(page).toHaveURL(new RegExp(`/w/demo/tickets/${targetKey}-\\d+$`));
  await expect(page.getByRole("button", { name: /^Sprint:/ }).first()).not.toContainText("Demo Sprint 1");

  await gotoReady(page, `/w/demo/p/${targetKey}/board`);
  await expect(page.getByText(title).first()).toBeVisible();
  await gotoReady(page, "/w/demo/p/DEMO/board");
  await expect(page.locator('[data-slot="ticket-card"]').filter({ hasText: title })).toHaveCount(0);
});

test("D10a: tickets list CSV export downloads the filtered rows with RFC4180 escaping", async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  const quoted = await createTicketWithKeyboard(page, `Export, "quoted" ${stamp}`);
  const plain = await createTicketWithKeyboard(page, `Export plain ${stamp}`);

  await gotoReady(page, `/w/demo/p/DEMO/tickets?q=${stamp}`);
  await expect(page.getByText(new RegExp(`Export plain ${stamp}`))).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByRole("button", { name: "More actions" })
      .click()
      .then(() => page.getByRole("menuitem", { name: "Export CSV" }).click()),
  ]);
  expect(download.suggestedFilename()).toBe("demo-tickets.csv");
  const path = `/tmp/opencode/tickets-export-${stamp}.csv`;
  await download.saveAs(path);

  const text = (await readFile(path, "utf8")).replace(/^\uFEFF/, "");
  const lines = text.split("\r\n").filter((line) => line.length > 0);
  expect(lines[0]?.startsWith("Ticket key,Summary,Ticket Type,")).toBe(true);
  expect(lines).toHaveLength(3);
  expect(text).toContain(quoted);
  expect(text).toContain(plain);
  expect(text).toContain(`"Export, ""quoted"" ${stamp}"`);
  expect(text).not.toContain("Set up the demo workspace");
});
