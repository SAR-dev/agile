import { expect, test } from "playwright/test";
import { issueEventFields, watcherCount } from "./fixtures";
import { createIssueWithKeyboard, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("E10: watching and unwatching an issue persists", async ({ page }) => {
  const key = await createIssueWithKeyboard(page, `Watch ${Date.now()}`);
  await page.goto(`/w/demo/issues/${key}`);
  const before = await watcherCount(key);
  expect(before).toBeGreaterThan(0); // the reporter is a watcher
  await page.getByRole("button", { name: /^Watching / }).click();
  await expect(page.getByText("Stopped watching")).toBeVisible();
  // Read the persisted state directly: PPR pages may briefly serve a cached render.
  await expect.poll(() => watcherCount(key)).toBe(before - 1);
});

test("E9: linking a blocker shows the blocked badge and the link can be removed", async ({ page }) => {
  const key = await createIssueWithKeyboard(page, `Linked ${Date.now()}`);
  await page.goto(`/w/demo/issues/${key}`);
  await page.getByRole("button", { name: "Linked issues" }).click();
  // The form lives behind the section's own add button now.
  await page.getByRole("button", { name: "Link issue" }).first().click();
  const form = page.locator('[data-slot="link-issue-form"]');
  await form.getByLabel("Search issues").fill("Set up the demo workspace");
  await form.getByLabel("Relation").click();
  await page.getByRole("option", { name: "is blocked by", exact: true }).click();
  const target = form.getByRole("option").filter({ hasText: "Set up the demo workspace" }).first();
  await target.waitFor();
  await target.click();
  await form.getByRole("button", { name: "Link issue" }).click();
  await expect(page.getByText("Issues linked")).toBeVisible();
  await expect(page.locator('[data-slot="blocked-badge"]')).toHaveAttribute("aria-label", "Blocked by 1 issue");

  await page
    .locator('[data-slot="linked-issues"]')
    .getByRole("button", { name: /^Remove link to DEMO-\d+$/ })
    .click();
  await expect(page.getByText("Link removed")).toBeVisible();
  await expect(page.locator('[data-slot="blocked-badge"]')).toHaveCount(0);
});

test("E11: a subtask created from an issue inherits its parent's sprint", async ({ page }) => {
  const summary = `Parent with sprint ${Date.now()}`;
  const parent = await createIssueWithKeyboard(page, summary);
  await page.goto(`/w/demo/issues/${parent}`);
  await page.getByRole("button", { name: /^Sprint:/ }).click();
  await page.getByRole("menuitemradio", { name: /Demo Sprint 1/ }).click();
  await expect(page.getByRole("button", { name: /^Sprint: Demo Sprint 1/ })).toBeVisible();

  // A persisted create draft could carry a subtask type; start clean.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Child issues" }).click();
  // The inline create row lives behind the section's own add button now.
  await page.getByRole("button", { name: "Add child issue" }).first().click();
  const inline = page.locator('[data-slot="inline-create-row"]');
  await inline.getByRole("textbox").fill(`Child of ${parent}`);
  await inline.getByRole("button", { name: "More options" }).click();
  const dialog = page.getByRole("dialog", { name: /New issue in/ });
  await dialog.waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Create issue" }).click();
  await dialog.waitFor({ state: "hidden" });

  const child = (await page.getByText(/DEMO-\d+ created/).textContent())?.match(/DEMO-\d+/)?.[0];
  expect(child).toBeTruthy();
  await page.goto(`/w/demo/issues/${child}`);
  await expect(page.getByRole("button", { name: /^Sprint: Demo Sprint 1/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Parent:/ })).toContainText(summary);
});

test("E11: the epics page lists a child of an epic", async ({ page }) => {
  const epicTitle = `Epic ${Date.now()}`;
  const parent = await createIssueWithKeyboard(page, epicTitle);
  await page.goto(`/w/demo/issues/${parent}`);
  await page
    .getByRole("button", { name: /^Type:/ })
    .first()
    .click();
  await page.getByRole("menuitemradio", { name: /Epic/ }).click();
  // The picker is optimistic but its fieldset is disabled while the write is
  // pending: wait for it to re-enable before reloading, or the child dialog
  // validates against the old parent type.
  const typeField = page
    .locator('[data-slot="field-row"]')
    .filter({ has: page.getByRole("button", { name: /^Type:/ }) })
    .first();
  await expect(typeField.getByRole("button", { name: /^Type: Epic/ })).toBeEnabled();

  // A persisted create draft could carry a subtask type; start clean.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Child issues" }).click();
  // The inline create row lives behind the section's own add button now.
  await page.getByRole("button", { name: "Add child issue" }).first().click();
  const inline = page.locator('[data-slot="inline-create-row"]');
  await inline.getByRole("textbox").fill("Epic child");
  await inline.getByRole("button", { name: "More options" }).click();
  const dialog = page.getByRole("dialog", { name: /New issue in/ });
  await dialog.waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Create issue" }).click();
  await expect(page.getByText(/DEMO-\d+ created/)).toBeVisible();
  const child = /DEMO-\d+/.exec((await page.getByText(/DEMO-\d+ created/).textContent()) ?? "")?.[0];
  expect(child).toBeTruthy();

  await page.goto("/w/demo/p/DEMO/epics");
  await expect(page.getByRole("heading", { name: "Epics" })).toBeVisible();
  await page.getByRole("button", { name: `Expand ${epicTitle}` }).click();
  await expect(page.getByRole("link", { name: new RegExp(child ?? "DEMO-\\d+") }).first()).toBeVisible();
});

test("E14: the side sheet and full page render the same issue data", async ({ page }) => {
  const key = await createIssueWithKeyboard(page, `Parity ${Date.now()}`);
  await page.goto(`/w/demo/p/DEMO/board?selected=${key}`);
  const sheet = page.locator('[data-slot="issue-sheet"]');
  await expect(sheet.getByRole("heading", { name: key })).toBeVisible();
  const sheetSummary = (await sheet.locator("h1").textContent())?.trim() ?? key;
  await expect(sheet.getByText(`Parity`, { exact: false }).first()).toBeVisible();

  await page.goto(`/w/demo/issues/${key}`);
  await expect(page.getByRole("heading", { name: sheetSummary })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Status:/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Attachments" })).toBeVisible();
});

test("E12: archiving an issue removes it from board, list and search but keeps activity", async ({ page }) => {
  const summary = `Archive me ${Date.now()}`;
  const key = await createIssueWithKeyboard(page, summary);
  await page.goto(`/w/demo/issues/${key}`);
  await page.getByRole("button", { name: "More issue actions" }).click();
  await page.getByRole("menuitem", { name: "Archive issue" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Archive issue" }).click();
  await expect(page.getByText("Issue archived")).toBeVisible();

  await page.goto("/w/demo/p/DEMO/board");
  // Match the card's link exactly: hasText would also hit DEMO-50x once the suite has many issues.
  await expect(page.locator(`[data-slot="issue-card"][href$="/issues/${key}"]`)).toHaveCount(0);
  await page.goto("/w/demo/p/DEMO/issues");
  await expect(page.getByText(summary)).toHaveCount(0);
  await page.goto(`/w/demo/search?q=${encodeURIComponent(summary)}`);
  await expect(page.getByText("No results. Check the spelling or clear a filter.")).toBeVisible();

  // The issue is no longer viewable, but its activity history is retained.
  expect(await issueEventFields(key)).toEqual(expect.arrayContaining([{ type: "field_changed", field: "deleted" }]));
});
