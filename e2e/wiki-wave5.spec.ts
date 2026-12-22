import { expect, type Page, test } from "playwright/test";
import { backdateWikiPage, countPageNotifications, pageIdFromUrl, setPageReviewDueOn } from "./fixtures";
import { gotoReady, setWikiAccess, signIn, signInAs } from "./helpers";

const MEMBER = "member@example.test";

test.beforeEach(async ({ context, baseURL }) => {
  await setWikiAccess(MEMBER, "edit");
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** Create a page in DOCS, type the marker, publish; lands on the view page. */
async function publishNewPage(page: Page, title: string, marker: string): Promise<string> {
  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill(title);
  await dialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  // The editor mounts reliably only after a full reload (soft-nav race).
  await gotoReady(page, page.url());
  await page.locator(".ProseMirror").click();
  await page.keyboard.type(marker);
  await page.getByRole("button", { name: "Publish" }).first().click();
  const publishDialog = page.getByRole("dialog");
  await publishDialog.waitFor({ state: "visible" });
  await publishDialog.getByRole("button", { name: "Publish" }).click();
  await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });
  await expect(page.getByText(marker).first()).toBeVisible();
  return pageIdFromUrl(page.url());
}

async function moreAction(page: Page, name: string | RegExp): Promise<void> {
  await page.getByRole("button", { name: "More page actions" }).click();
  await page.getByRole("menuitem", { name }).click();
}

// The header badge sits in its own div under the page title; page-tree
// badges for other pages share the slot, so scope to that container.
const badge = (page: Page) => page.locator('div[class="mt-2"] > [data-slot="verification-badge"]');

test("C1: marking a page verified shows the badge with its owner; clearing hides it again", async ({ page }) => {
  const stamp = Date.now();
  await publishNewPage(page, `Owned page ${stamp}`, `owner probe ${stamp}`);

  // Show by exception: an unverified page that is not stale has no verification line.
  await expect(badge(page)).toHaveCount(0);

  await moreAction(page, /Set owner/);
  const ownerDialog = page.getByRole("dialog");
  await ownerDialog.getByLabel("Page owner").click();
  await page.getByRole("option", { name: "Demo Member" }).click();
  await ownerDialog.getByRole("button", { name: "Save owner" }).click();
  await expect(page.getByText("Owner saved")).toBeVisible();

  await moreAction(page, "Mark verified");
  await expect(page.getByText("Page marked verified")).toBeVisible();
  await expect(badge(page)).toContainText("Verified");
  await expect(badge(page)).toContainText("Owner: Demo Member");
  await expect(badge(page)).toContainText(/Checked/);

  await moreAction(page, "Clear verification");
  await page.getByRole("alertdialog").getByRole("button", { name: "Clear verification" }).click();
  await expect(page.getByText("Verification cleared")).toBeVisible();
  await expect(badge(page)).toHaveCount(0);
});

test("C1/C2: review queue lists overdue and stale pages, verify dequeues, stale nudge dedupes, non-admin blocked", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const url = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  const dueTitle = `Review due ${stamp}`;
  const staleTitle = `Stale page ${stamp}`;

  const dueId = await publishNewPage(page, dueTitle, `due probe ${stamp}`);
  await moreAction(page, "Mark verified");
  await expect(page.getByText("Page marked verified")).toBeVisible();
  await setPageReviewDueOn(dueId, 1);

  const staleId = await publishNewPage(page, staleTitle, `stale probe ${stamp}`);
  await backdateWikiPage(staleId, 91, MEMBER);

  await gotoReady(page, `/w/demo/wiki/DOCS/review?fresh=${stamp}`);
  await expect(page.getByRole("heading", { name: "Review queue" })).toBeVisible();
  const dueRow = page.locator("div", { has: page.getByRole("link", { name: dueTitle }) }).last();
  await expect(dueRow).toContainText("Review due");
  await expect(dueRow).toContainText(/Due /);

  const staleSection = page.locator('section[aria-label="Stale pages"]');
  const staleRow = staleSection.locator("div", { has: page.getByRole("link", { name: staleTitle }) }).last();
  await expect(staleRow).toContainText("Stale");
  await expect(staleRow).toContainText("Never viewed");

  // Verify dequeues the overdue page.
  await dueRow.getByRole("button", { name: "Mark verified" }).click();
  await expect(page.getByText("Page marked verified")).toBeVisible();
  await expect.poll(async () => page.getByRole("link", { name: dueTitle }).count()).toBe(0);

  // Nudge the stale owner once; the second click is deduped for a week.
  await staleRow.getByRole("button", { name: "Remind owner" }).click();
  await expect(page.getByText(/Reminder sent to/)).toBeVisible();
  await expect.poll(() => countPageNotifications(MEMBER, "page_review_due", staleId)).toBe(1);
  // The toast sits over this row, and sonner pauses its timer while the pointer is
  // on it — step off it so it can fade before the dedupe click.
  await page.mouse.move(0, 0);
  await expect(page.getByText(/Reminder sent to/)).toBeHidden({ timeout: 15_000 });
  await staleRow.getByRole("button", { name: "Remind owner" }).click();
  await expect(page.getByText("The owner was already reminded this week")).toBeVisible();
  expect(await countPageNotifications(MEMBER, "page_review_due", staleId)).toBe(1);

  // Non-admins see the gated empty state, not the queue.
  const memberCtx = await browser.newContext({ baseURL: url });
  try {
    await signInAs(memberCtx, url, MEMBER);
    const memberPage = await memberCtx.newPage();
    await gotoReady(memberPage, "/w/demo/wiki/DOCS/review");
    await expect(memberPage.getByText("Only space admins can see the review queue.")).toBeVisible();
  } finally {
    await memberCtx.close();
  }
});

test("C3: page and space watchers are notified on publish and comment; the actor is excluded", async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000);
  const url = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  const pageId = await publishNewPage(page, `Watched page ${stamp}`, `watch probe ${stamp}`);
  const viewUrl = `/w/demo/wiki/DOCS/${pageId}`;

  const memberCtx = await browser.newContext({ baseURL: url });
  try {
    await signInAs(memberCtx, url, MEMBER);
    const memberPage = await memberCtx.newPage();

    await gotoReady(memberPage, viewUrl);
    const watchPage = memberPage.locator('[data-slot="watch-button"][data-watch-target="page"]');
    await expect(watchPage).toBeVisible();
    await watchPage.click();
    await expect(watchPage).toHaveAttribute("aria-pressed", "true");
    await expect(memberPage.getByText("Watching this page")).toBeVisible();

    await gotoReady(memberPage, "/w/demo/wiki/DOCS");
    const watchSpace = memberPage.locator('[data-slot="watch-button"][data-watch-target="space"]');
    await watchSpace.click();
    await expect(watchSpace).toHaveAttribute("aria-pressed", "true");

    // Owner publishes an edit: one page_updated fan-out (page+space dedupes), none for the actor.
    await gotoReady(page, `${viewUrl}/edit`);
    await page.locator(".ProseMirror").click();
    await page.keyboard.type(` edit ${stamp}`);
    await page.getByRole("button", { name: "Publish" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
    await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });
    await expect.poll(() => countPageNotifications(MEMBER, "page_updated", pageId), { timeout: 15_000 }).toBe(1);
    expect(await countPageNotifications("owner@example.test", "page_updated", pageId)).toBe(0);

    // Owner comments: page_commented fan-out lands too.
    await page.getByLabel("Write a comment").fill(`watch comment ${stamp}`);
    await page.locator("#comments").getByRole("button", { name: "Comment", exact: true }).click();
    await expect(page.getByText("Comment added")).toBeVisible();
    await expect.poll(() => countPageNotifications(MEMBER, "page_commented", pageId), { timeout: 15_000 }).toBe(1);
  } finally {
    // Restore: stop watching the space so later specs start clean.
    const memberPage = await memberCtx.newPage().catch(() => null);
    if (memberPage) {
      await gotoReady(memberPage, "/w/demo/wiki/DOCS").catch(() => undefined);
      const watchSpace = memberPage.locator('[data-slot="watch-button"][data-watch-target="space"]');
      if ((await watchSpace.getAttribute("aria-pressed").catch(() => null)) === "true") {
        await watchSpace.click().catch(() => undefined);
      }
    }
    await memberCtx.close();
  }
});
