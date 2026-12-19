import { expect, test } from "playwright/test";
import { createMeetingRow, deleteMeetingRow, setIssueDates } from "./fixtures";
import { gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** ISO dates in the viewer's current month: the 2nd and 5th. */
function currentMonthDates(): { start: string; due: string; ym: string } {
  const now = new Date();
  const ym = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  return { start: `${ym}-02`, due: `${ym}-05`, ym };
}

test("calendar: dated issues appear by start/due, month navigation and category filter work, chip opens the issue", async ({ page }) => {
  test.setTimeout(180_000);
  const { start, due } = currentMonthDates();
  const prevYmd = (() => {
    const now = new Date();
    const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    return `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;
  })();
  try {
    await setIssueDates("DEMO-3", start, due);
    await gotoReady(page, "/w/demo/p/DEMO/calendar");
    const chip = page.getByRole("button", { name: /Write the welcome page/ }).first();
    await expect(chip).toBeVisible();

    // Category filter: DEMO-3 is To do, so filtering to Done hides it.
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(page).toHaveURL(/category=done/);
    await expect(chip).toBeHidden();
    await page.getByRole("button", { name: "All", exact: true }).click();
    await expect(chip).toBeVisible();

    // Previous month via the toolbar URL param shows that month's grid.
    // (The span may still appear on December spillover days of the November
    // grid; the month heading is the discriminating signal.)
    await gotoReady(page, `/w/demo/p/DEMO/calendar?month=${prevYmd}`);
    const prev = new Date(`${prevYmd}-15T00:00:00Z`);
    const prevLabel = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(prev);
    await expect(page.getByText(prevLabel, { exact: true })).toBeVisible();

    // Back to the current month and open the issue from its chip: the calendar opens
    // the issue sheet in place instead of leaving the page.
    await gotoReady(page, "/w/demo/p/DEMO/calendar");
    await page
      .getByRole("button", { name: /Write the welcome page/ })
      .first()
      .click();
    await expect(page.getByRole("dialog")).toContainText("Write the welcome page");
    await expect(page).toHaveURL(/\/calendar/);
  } finally {
    await setIssueDates("DEMO-3", null, null);
  }
});

test("calendar: week and agenda views keep spans and filters in the URL", async ({ page }) => {
  test.setTimeout(180_000);
  const { start, due, ym } = currentMonthDates();
  try {
    await setIssueDates("DEMO-3", start, due);
    await gotoReady(page, `/w/demo/p/DEMO/calendar?view=week&day=${start}&month=${ym}`);
    await expect(page.locator('[data-slot="week-calendar"]')).toBeVisible();
    await expect(page.getByText(/Write the welcome page/).first()).toBeVisible();

    await page.getByRole("button", { name: "Agenda", exact: true }).click();
    await expect(page).toHaveURL(/view=agenda/);
    await expect(page.locator('[data-slot="agenda-calendar"]')).toBeVisible();
    // One row for the whole span, carrying its date range.
    await expect(page.getByText(/Write the welcome page/)).toHaveCount(1);
    await expect(page.locator('[data-slot="agenda-calendar"]').getByText(/–/)).toBeVisible();

    await page.locator("#calendar-assignee").selectOption({ index: 1 });
    await expect(page).toHaveURL(/assignee=/);
    await expect(page).toHaveURL(/view=agenda/);
  } finally {
    await setIssueDates("DEMO-3", null, null);
  }
});

test("calendar: meetings appear by default, toggle hides them, chip opens the meeting", async ({ page }) => {
  test.setTimeout(180_000);
  const { start } = currentMonthDates();
  const title = `Calendar sync ${Date.now()}`;
  const meetingId = await createMeetingRow(title, start);
  try {
    await gotoReady(page, "/w/demo/p/DEMO/calendar");
    const chip = page.getByRole("button", { name: new RegExp(title) }).first();
    await expect(chip).toBeVisible();

    await page.getByRole("button", { name: "Meetings", exact: true }).click();
    await expect(page).toHaveURL(/meetings=0/);
    await expect(chip).toBeHidden();

    await page.getByRole("button", { name: "Meetings", exact: true }).click();
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(page).toHaveURL(new RegExp(`/meetings/${meetingId}$`));
  } finally {
    await deleteMeetingRow(meetingId);
  }
});
