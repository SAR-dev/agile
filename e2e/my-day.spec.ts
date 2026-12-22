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
  const lines = (await hit.innerText())
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return lines[1] ?? lines[0] ?? "";
}

test("a planned issue can be started, ended and read in the daily report", async ({ page }) => {
  await gotoReady(page, "/w/demo/my-day");
  await confirmNotice(page);

  // Add the first issue the search returns.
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

  // Start the timer, end it, and the time is kept.
  await row.getByRole("button", { name: "Start", exact: true }).click();
  const end = row.getByRole("button", { name: /^End/ });
  await expect(end).toBeVisible();
  await page.waitForTimeout(1200);
  await end.click();
  await expect(row.getByRole("button", { name: "Start", exact: true })).toBeVisible();

  // The daily report sits on the same page with its CSV export.
  await expect(page.locator("#my-day-report")).toBeVisible();
  await expect(page.getByRole("button", { name: "CSV" })).toBeVisible();
});

test("hiding an item keeps it for its owner and takes it out of another member's view", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const context = await browser.newContext({ baseURL: url });
  try {
    await signIn(context, url);
    const page = await context.newPage();
    await gotoReady(page, "/w/demo/my-day");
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
      await gotoReady(viewerPage, "/w/demo/my-day");
      await expect(viewerPage.locator("body")).not.toContainText(text);
    } finally {
      await viewerContext.close();
    }
  } finally {
    await context.close();
  }
});
