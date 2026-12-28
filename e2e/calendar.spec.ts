import { expect, test } from "playwright/test";
import { createMeetingRow, deleteMeetingRow, setTicketDates } from "./fixtures";
import { gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** ISO dates in the viewer's current month: the 2nd and 5th. */
function currentMonthDates(): { start: string; due: string } {
  const now = new Date();
  const ym = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  return { start: `${ym}-02`, due: `${ym}-05` };
}

test("calendar: a dated ticket is a bar on the timeline; zoom and the status filter work, the bar opens the ticket", async ({ page }) => {
  test.setTimeout(180_000);
  const { start, due } = currentMonthDates();
  try {
    await setTicketDates("DEMO-3", start, due);
    await gotoReady(page, "/w/demo/p/DEMO/calendar");
    const bar = page.locator("[data-timeline-bar]").filter({ hasText: /Write the welcome page/ });
    await expect(bar).toBeVisible();
    await expect(page.locator("[data-timeline-today]")).toBeVisible();

    // Zoom changes the scale and keeps the bar.
    await page.getByRole("button", { name: "Week", exact: true }).click();
    await expect(page.getByRole("button", { name: "Week", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(bar).toBeVisible();

    // Status filter: DEMO-3 is To do, so filtering to Done hides it and shows the empty
    // state. Every timeline filter now lives behind one Filters sheet.
    await page.getByRole("button", { name: "Filters" }).click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.locator("#timeline-category").selectOption("done");
    await sheet.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/category=done/);
    await expect(bar).toBeHidden();
    await expect(page.getByText("No dated tickets.")).toBeVisible();
    await page.getByRole("link", { name: "Clear filters" }).last().click();
    await expect(page).not.toHaveURL(/category=/);
    await expect(bar).toBeVisible();

    // The bar opens the ticket panel in place instead of leaving the page
    // (docked on desktop, modal dialog on narrow screens).
    await bar.click();
    const panel = page.getByRole("dialog").or(page.locator('[data-slot="ticket-sheet"]')).first();
    await expect(panel).toContainText("Write the welcome page");
    await expect(page).toHaveURL(/\/calendar/);
  } finally {
    await setTicketDates("DEMO-3", null, null);
  }
});

test("calendar: the ticket key links to the ticket page", async ({ page }) => {
  test.setTimeout(180_000);
  const { start, due } = currentMonthDates();
  try {
    await setTicketDates("DEMO-3", start, due);
    await gotoReady(page, "/w/demo/p/DEMO/calendar");
    await page.getByRole("link", { name: "DEMO-3", exact: true }).click();
    await expect(page).toHaveURL(/\/w\/demo\/tickets\/DEMO-3$/);
  } finally {
    await setTicketDates("DEMO-3", null, null);
  }
});

test("calendar: meetings are not on the project timeline", async ({ page }) => {
  test.setTimeout(180_000);
  const { start } = currentMonthDates();
  const title = `Calendar sync ${Date.now()}`;
  const meetingId = await createMeetingRow(title, start);
  try {
    await gotoReady(page, "/w/demo/p/DEMO/calendar");
    await expect(page.getByText(title)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Meetings", exact: true })).toHaveCount(0);
  } finally {
    await deleteMeetingRow(meetingId);
  }
});
