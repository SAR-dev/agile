import { expect, test } from "playwright/test";
import { gotoReady, signIn, signInAs } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

const plan = (page: import("playwright/test").Page) => page.locator(`ul[aria-label="The day's plan"]`);

/** The first-use notice opens before the first item; confirm it when it is there. */
async function confirmNotice(page: import("playwright/test").Page) {
  await page
    .getByRole("button", { name: "I understand" })
    .click({ timeout: 3000 })
    .catch(() => undefined);
}
const results = (page: import("playwright/test").Page) => page.getByRole("list", { name: "Search results" });

/** The linked text of a search hit (`DEMO-12 · Title`), which is what the plan row shows too. */
async function hitText(hit: import("playwright/test").Locator): Promise<string> {
  // The hit's other text is the "Ticket" badge and the Add/Add hidden buttons.
  return ((await hit.locator("span.min-w-0").textContent()) ?? "").trim();
}

test("a planned ticket can be started, stopped and read in the range history", async ({ page }) => {
  const stamp = Date.now();
  await gotoReady(page, "/w/demo/day-plan");
  await confirmNotice(page);

  // Add the first ticket the search returns.
  await page.getByLabel("Search to add").fill("DEMO");
  // Wait for a real hit (the list shows "No matches." while the search is pending).
  const hit = results(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: "Add", exact: true }) })
    .first();
  await expect(hit).toBeVisible();
  const text = await hitText(hit);
  await hit.getByRole("button", { name: "Add", exact: true }).click();

  const row = plan(page).locator("li", { hasText: text }).first();
  await expect(row).toBeVisible();

  // Start the timer, stop it, and the work is kept. There are no hour totals and no CSV anywhere.
  await row.getByRole("button", { name: "Start", exact: true }).click();
  const stop = row.getByRole("button", { name: /^Stop/ });
  await expect(stop).toBeVisible();
  await page.waitForTimeout(1200);
  await stop.click();
  await expect(row.getByRole("button", { name: "Start", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "CSV" })).toHaveCount(0);

  // Set an optional planned time in 30-minute steps; the row then shows it.
  const viewedDay = await page.getByLabel("Pick a day").inputValue();
  await row.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Planned time" }).click();
  await page.getByLabel("Ends").fill(`${viewedDay}T11:00`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row.getByText(/Planned time/)).toBeVisible();

  // Add a plain-text item and mark it blocked with a reason the team can see.
  await page.getByRole("button", { name: "Switch to text item" }).click();
  const textTitle = `support rotation ${stamp}`;
  await page.getByLabel(/Add a text item/).fill(textTitle);
  await page.locator("form").getByRole("button", { name: "Add", exact: true }).click();
  const textRow = plan(page).locator("li", { hasText: textTitle }).first();
  await expect(textRow).toBeVisible();
  await textRow.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Mark blocked" }).click();
  await page.getByLabel("Reason").fill("Waiting on access");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(textRow.getByText(/Waiting on access/)).toBeVisible();

  // The meetings list (with its hide toggle) stays on the day page; there is no totals card.
  await expect(page.locator("#day-plan-report")).toBeVisible();

  // The range history re-reads the same work for a date range, on its own tab, with no person picker.
  await page.getByRole("tab", { name: "Reports" }).click();
  const range = page.getByRole("region", { name: "Range report" });
  await expect(range).toBeVisible();
  await expect(range.getByLabel("Person")).toHaveCount(0);
  await expect(range.getByRole("button", { name: "CSV" })).toHaveCount(0);
  await range.getByRole("button", { name: "Run report" }).click();
  await expect(range).toContainText(text);
});

test("hiding an item keeps it for its owner and takes it out of another member's view", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const context = await browser.newContext({ baseURL: url });
  try {
    await signIn(context, url);
    const page = await context.newPage();
    await gotoReady(page, "/w/demo/day-plan");
    await confirmNotice(page);
    await page.getByLabel("Search to add").fill("DEMO");
    const hit = results(page)
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: "Add hidden", exact: true }) })
      .nth(1);
    await expect(hit).toBeVisible();
    const text = await hitText(hit);
    await hit.getByRole("button", { name: "Add hidden", exact: true }).click();
    const row = plan(page).locator("li", { hasText: text }).first();
    await expect(row).toBeVisible();
    await expect(row.getByText("Hidden")).toBeVisible();

    // Another member of the same workspace no longer sees it.
    const viewerContext = await browser.newContext({ baseURL: url });
    try {
      await signInAs(viewerContext, url, "member@example.test");
      const viewerPage = await viewerContext.newPage();
      await gotoReady(viewerPage, "/w/demo/day-plan");
      await expect(viewerPage.locator("body")).not.toContainText(text);
    } finally {
      await viewerContext.close();
    }
  } finally {
    await context.close();
  }
});

test("the team view shows another member's running timer on the day line", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const ownerContext = await browser.newContext({ baseURL: url });
  const memberContext = await browser.newContext({ baseURL: url });
  try {
    // The owner plans an item and starts its timer.
    await signIn(ownerContext, url);
    const ownerPage = await ownerContext.newPage();
    await gotoReady(ownerPage, "/w/demo/day-plan");
    await confirmNotice(ownerPage);
    await ownerPage.getByLabel("Search to add").fill("DEMO");
    const hit = results(ownerPage)
      .getByRole("listitem")
      .filter({ has: ownerPage.getByRole("button", { name: "Add", exact: true }) })
      .first();
    await expect(hit).toBeVisible();
    const text = await hitText(hit);
    await hit.getByRole("button", { name: "Add", exact: true }).click();
    const row = plan(ownerPage).locator("li", { hasText: text }).first();
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Start", exact: true }).click();
    const end = row.getByRole("button", { name: /^Stop/ });
    await expect(end).toBeVisible();

    // A member opens the team view on the list view and sees the owner's plan there.
    await signInAs(memberContext, url, "member@example.test");
    const memberPage = await memberContext.newPage();
    await gotoReady(memberPage, "/w/demo/day-plan?view=team");
    await expect(memberPage.getByRole("tab", { name: "Team" })).toHaveAttribute("aria-selected", "true");
    await expect(memberPage.getByText("Times in")).toBeVisible();
    await expect(memberPage.getByRole("radio", { name: "List" })).toBeVisible();
    await expect(memberPage.getByRole("list", { name: "What everyone is working on" })).toContainText(text);
    await expect(memberPage.getByText("Items without a planned time stay on the day their owner picked them.")).toBeVisible();

    // The timeline is behind the toggle: the owner's row and their running block are there.
    await memberPage.getByRole("radio", { name: "Timeline" }).click();
    const ownerRow = memberPage.locator("[data-team-row]").filter({ hasText: "Demo Owner" }).first();
    await expect(ownerRow).toBeVisible();
    await expect(ownerRow.getByRole("button", { name: new RegExp(text.split(" · ")[0] ?? "") }).first()).toBeVisible();

    // Leave no timer running behind.
    await end.click();
  } finally {
    await ownerContext.close();
    await memberContext.close();
  }
});

test("a meeting I attend appears in my day plan", async ({ page }) => {
  const stamp = Date.now();
  const title = `Day plan sync ${stamp}`;
  const now = new Date();
  const today = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-${String(now.getUTCDate()).padStart(2, "0")}`;

  await gotoReady(page, "/w/demo/meetings/new");
  const form = page.locator('[data-slot="meeting-form"]');
  await expect(form).toBeVisible();
  await form.getByLabel("Title").fill(title);
  await form.locator('input[type="date"]').fill(today);
  await form.getByText("Organize").click();
  await form.getByLabel("Agenda space").selectOption("DOCS");
  // The creator is preselected as an attendee, so no extra picking is needed.
  await form.getByText("People").click();
  await expect(form.getByRole("region", { name: "Attendees" })).toContainText("Demo Owner");
  await form.getByRole("button", { name: "Create meeting" }).click();
  await expect(page).toHaveURL(/\/w\/demo\/meetings\/[0-9a-f-]{36}$/, { timeout: 30_000 });

  await gotoReady(page, `/w/demo/day-plan?day=${today}`);
  const meetings = page.getByRole("region", { name: "Meetings" });
  await expect(meetings).toContainText(title);
  await expect(meetings.getByRole("button", { name: "Hide from others" }).first()).toBeVisible();
});
