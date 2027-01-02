import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("meetings: create a meeting with an agenda page, add an action item and convert it to an ticket", async ({ page }) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  const title = `Weekly sync ${stamp}`;
  const itemLabel = `Follow up ${stamp}`;

  await gotoReady(page, "/w/demo/meetings");
  // "New meeting" is a link to its own page, not a dialog. An empty list repeats it in the empty state.
  await page.getByRole("link", { name: "New meeting" }).first().click();
  await expect(page).toHaveURL(/\/w\/demo\/meetings\/new$/);
  const form = page.locator('[data-slot="meeting-form"]');
  await expect(form).toBeVisible();
  await form.getByLabel("Title").fill(title);
  const today = new Date();
  const iso = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, "0")}-${String(today.getUTCDate()).padStart(2, "0")}`;
  // The date field defaults to today.
  await expect(form.locator('input[type="date"]')).toHaveValue(iso);
  await form.locator('input[type="date"]').fill(iso);
  await form.getByText("Organize").click();
  await form.getByLabel("Agenda space").selectOption("DOCS");
  await form.getByRole("button", { name: "Create meeting" }).click();

  // Lands on the detail page; the agenda wiki page was created with the title.
  await expect(page).toHaveURL(/\/w\/demo\/meetings\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Open agenda" })).toBeVisible();
  await expect(page.getByText(title).first()).toBeVisible();

  // Outcomes save round-trips through the inline editor.
  await page.getByRole("button", { name: "Actions for Outcomes" }).click();
  await page.getByRole("menuitem", { name: "Edit outcomes" }).click();
  await page.getByRole("textbox", { name: "Outcomes" }).fill(`Decided ${stamp}`);
  await page.getByRole("button", { name: "Save outcomes" }).click();
  await expect(page.getByText("Outcomes saved")).toBeVisible();

  // Title editing round-trips through the edit page and returns to the meeting.
  const meetingUrl = page.url();
  await page.getByRole("button", { name: "More actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Edit meeting" }).click();
  await expect(page).toHaveURL(`${meetingUrl}/edit`);
  await page.locator("#meeting-edit-title").fill(`${title} updated`);
  await page.getByRole("button", { name: "Save meeting" }).click();
  await expect(page.getByText("Meeting updated")).toBeVisible();
  await expect(page).toHaveURL(meetingUrl);
  await expect(page.getByText(`${title} updated`).first()).toBeVisible();

  // Action items can be edited and deleted while they are open.
  const typoLabel = `Typo ${stamp}`;
  await page.getByPlaceholder("New action item").fill(typoLabel);
  await page.getByRole("button", { name: "Add item" }).click();
  const typoRow = page.locator('[data-slot="action-item-row"]', { hasText: typoLabel });
  await expect(typoRow).toBeVisible();
  await typoRow.getByRole("button", { name: `Actions for ${typoLabel}` }).click();
  await page.getByRole("menuitem", { name: "Edit action item" }).click();
  await page.getByLabel("Edit action item").fill(`Fixed ${stamp}`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Action item updated")).toBeVisible();
  const fixedRow = page.locator('[data-slot="action-item-row"]', { hasText: `Fixed ${stamp}` });
  await fixedRow.getByRole("button", { name: `Actions for Fixed ${stamp}` }).click();
  await page.getByRole("menuitem", { name: "Delete action item" }).click();
  await page.getByRole("alertdialog", { name: "Delete action item?" }).getByRole("button", { name: "Delete action item" }).click();
  await expect(page.getByText("Action item deleted")).toBeVisible();
  await expect(page.getByRole("alertdialog", { name: "Delete action item?" })).toBeHidden();
  await expect(fixedRow).toHaveCount(0);

  // Action item → one-click ticket conversion stamps the new key chip.
  await expect(page.getByPlaceholder("New action item")).toBeVisible();
  await page.getByPlaceholder("New action item").fill(itemLabel);
  await expect(page.getByRole("button", { name: "Add item" })).toBeEnabled();
  await page.getByRole("button", { name: "Add item" }).click();
  const row = page.locator('[data-slot="action-item-row"]', { hasText: itemLabel });
  await expect(row).toBeVisible();
  // An untagged meeting asks which project the ticket goes to before the action enables.
  await page.locator("#action-item-project").selectOption("DEMO");
  await row.getByRole("button", { name: `Actions for ${itemLabel}` }).click();
  await page.getByRole("menuitem", { name: "Create ticket" }).click();
  await expect(page.getByText("Ticket created")).toBeVisible();
  await expect(row.getByText("Created")).toBeVisible();
  await expect(row.locator('[data-slot="ticket-chip"]')).toBeVisible();
});

test("meetings: leaving a meeting with unsaved edits asks for confirmation", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoReady(page, "/w/demo/meetings");
  // The first test in this file leaves a meeting behind, so the list has at least one row.
  await page.locator('[data-slot="meeting-list"] a').first().click();
  await expect(page).toHaveURL(/\/meetings\/[0-9a-f-]{36}$/);
  await page.getByRole("button", { name: "More actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Edit meeting" }).click();
  await expect(page).toHaveURL(/\/meetings\/[0-9a-f-]{36}\/edit$/);
  await page.locator("#meeting-edit-title").fill(`Unsaved ${Date.now()}`);

  // Cancel is a client-side link, so it asks for itself; keeping the edits stays on the page.
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page.getByRole("alertdialog", { name: "Discard your changes?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(page).toHaveURL(/\/edit$/);

  let guarded = false;
  page.once("dialog", async (dialog) => {
    guarded = dialog.type() === "beforeunload";
    await dialog.dismiss();
  });
  // A real document navigation surfaces the beforeunload prompt (page.close
  // does not emit a Playwright dialog here); dismissing it keeps us put.
  await page.evaluate(() => {
    window.location.href = "/w/demo/meetings";
  });
  await page.waitForTimeout(1_000);
  expect(guarded).toBe(true);
  await expect(page).toHaveURL(/\/meetings\/[0-9a-f-]{36}\/edit$/);
});

test("meetings: an archived meeting has no edit page", async ({ page }) => {
  test.setTimeout(240_000);
  const title = `Archive me ${Date.now()}`;
  await gotoReady(page, "/w/demo/meetings/new");
  const form = page.locator('[data-slot="meeting-form"]');
  await form.getByLabel("Title").fill(title);
  await form.getByText("Organize").click();
  await form.getByLabel("Agenda space").selectOption("DOCS");
  await form.getByRole("button", { name: "Create meeting" }).click();
  await expect(page).toHaveURL(/\/meetings\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const meetingUrl = page.url();

  // Archive and restore live in the overflow menu of the reading view.
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Archive meeting" }).click();
  await page.getByRole("button", { name: "More actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Restore meeting" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Edit meeting" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  // No edit action on the archived meeting, and the edit URL sends people back to reading it.
  await gotoReady(page, `${new URL(meetingUrl).pathname}/edit`);
  await expect(page).toHaveURL(meetingUrl);
});

test("meetings: the calendar shows a meeting on its day and filters by title", async ({ page }) => {
  test.setTimeout(240_000);
  const title = `Calendar sync ${Date.now()}`;
  await gotoReady(page, "/w/demo/meetings/new");
  const form = page.locator('[data-slot="meeting-form"]');
  await form.getByLabel("Title").fill(title);
  await form.getByText("Organize").click();
  await form.getByLabel("Agenda space").selectOption("DOCS");
  await form.getByRole("button", { name: "Create meeting" }).click();
  await expect(page).toHaveURL(/\/w\/demo\/meetings\/[0-9a-f-]{36}$/, { timeout: 30_000 });

  // The list page links to the calendar, which opens on the current month (the form's date defaults to today).
  await gotoReady(page, "/w/demo/meetings");
  await page.getByRole("navigation", { name: "Meetings view" }).getByRole("link", { name: "Calendar" }).click();
  await expect(page).toHaveURL(/\/w\/demo\/meetings\/calendar/);
  // The month cell caps its chips, so filter to this meeting before expecting its chip.
  const search = page.locator('[data-slot="meetings-calendar-filters"]').getByPlaceholder("Search meetings");
  await search.fill(title);
  await search.press("Enter");
  await expect(page.locator('[data-slot="month-calendar"]').getByRole("button", { name: title })).toBeVisible();

  // The week view is part of the URL. A meeting without a start time sits in the All day strip, above a
  // 24-hour grid with seven day columns.
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(page).toHaveURL(/view=week&date=\d{4}-\d{2}-\d{2}/);
  const week = page.locator('[data-slot="week-calendar"]');
  await expect(week.locator('[data-slot="week-all-day"]').getByRole("button", { name: title })).toBeVisible();
  await expect(week.locator('[data-slot="week-day"]')).toHaveCount(7);
  await expect(week.locator('[data-slot="week-grid"]').getByText("11 PM")).toBeVisible();

  // Back to the month keeps the period in the URL.
  await page.getByRole("button", { name: "Month" }).click();
  await expect(page).toHaveURL(/month=\d{4}-\d{2}/);
  await expect(page.locator('[data-slot="month-calendar"]').getByRole("button", { name: title })).toBeVisible();

  // A search that matches nothing empties the month. Scope it: the cached list page stays in the DOM.
  await search.fill(`no-such-meeting-${Date.now()}`);
  await search.press("Enter");
  await expect(page.getByText("No meetings this month.")).toBeVisible();
});
