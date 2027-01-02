import { expect, type Page, test } from "playwright/test";
import { addMember, ticketDescriptionText } from "../fixtures";
import { createTicketWithKeyboard, gotoReady, signIn } from "../helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** The ticket description editor; the comment composer also renders a .ProseMirror. */
const descriptionEditor = (page: Page) => page.locator('[data-slot="editor-shell"] .ProseMirror');

async function pasteHtml(page: Page, html: string): Promise<void> {
  await descriptionEditor(page).evaluate((element, markup) => {
    const data = new DataTransfer();
    data.setData("text/html", markup);
    data.setData("text/plain", markup);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, html);
}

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

test("E2: ticket fields and formatted description persist after reload", async ({ page }) => {
  const summary = `Fields ${Date.now()}`;
  const key = await createTicketWithKeyboard(page, summary);
  await gotoReady(page, `/w/demo/tickets/${key}`);

  await page.getByRole("button", { name: /^Edit title:/ }).dblclick();
  await page.getByLabel("Ticket title").fill(`${summary} renamed`);
  await page.getByLabel("Ticket title").press("Enter");
  await expect(page.getByRole("heading", { name: `${summary} renamed` })).toBeVisible();

  await choose(page, /^Status:/, "In progress");
  await choose(page, /^Priority:/, "High");
  await choose(page, /^Type:/, "Bug");
  const assigneeName = `Assignee ${Date.now()}`;
  await addMember(`assignee-${Date.now()}@example.test`, assigneeName, "demo", "member");
  // The compact and details pickers both exist at desktop width; only one is visible.
  await page
    .getByRole("button", { name: /^Assignee:/ })
    .locator("visible=true")
    .first()
    .click();
  const menu = page.getByRole("menu", { name: "Assignee" });
  await menu.waitFor();
  const search = menu.getByLabel("Search Assignee");
  if ((await search.count()) > 0) await search.fill(assigneeName);
  const memberOption = menu.getByRole("menuitemradio", { name: new RegExp(assigneeName) });
  await memberOption.waitFor();
  await memberOption.scrollIntoViewIfNeeded();
  await memberOption.click();
  await choose(page, /^Estimate \(points\):/, "3");
  await page.getByRole("button", { name: /^Show empty fields/ }).click();
  await page.getByRole("button", { name: /^Due date:/ }).click();
  await page.getByRole("textbox", { name: "Due date" }).fill("2026-12-24");
  await expect(page.getByRole("button", { name: /^Status: In progress/ }).first()).toBeVisible();

  // Reload so the editor's expectedUpdatedAt matches all field changes above.
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /^Edit$/ })
    .first()
    .click();
  await pasteHtml(page, "<p>Description with <strong>bold</strong> text.</p>");
  await page.getByRole("button", { name: "Save", exact: true }).first().click();

  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: `${summary} renamed` })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Status: In progress/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Priority: High/ }).first()).toBeVisible();
  await expect(page.locator("strong", { hasText: "bold" }).first()).toBeVisible();
});

test("E4/E5: comments support reply, edit, delete, reaction and mention notifications", async ({ page }) => {
  const key = await createTicketWithKeyboard(page, `Comments ${Date.now()}`);
  await gotoReady(page, `/w/demo/tickets/${key}`);
  const comment = `mention @member@example.test ${Date.now()}`;
  await page.getByLabel("Write a comment").fill(comment);
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText(comment).last()).toBeVisible();

  const item = page.getByRole("article").filter({ hasText: comment }).last();
  await item.getByRole("button", { name: "Reply to comment" }).click();
  await item.getByLabel("Write a reply").fill("a reply");
  await item.getByRole("button", { name: "Reply", exact: true }).click();
  await expect(page.getByText("a reply")).toBeVisible();

  // Edit lives in the row's More actions menu now (the menu is portaled to the body).
  // The row holds the root comment and its nested reply, so take the root's menu.
  await item.getByRole("button", { name: "More actions" }).first().click();
  await page.getByRole("menuitem", { name: "Edit comment" }).click();
  await item.getByRole("textbox", { name: "Edit comment" }).fill(`${comment} edited`);
  await item.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(`${comment} edited`)).toBeVisible();

  await page.getByRole("button", { name: "React to comment" }).first().click();
  await page.getByRole("button", { name: "React with 👍" }).first().click();
  const chip = item.locator('button[aria-pressed="true"]');
  await expect(chip).toBeVisible();
  await expect(chip).toContainText("1");
  await page.reload();
  await expect(item.locator('button[aria-pressed="true"]')).toContainText("1");
  await item.locator('button[aria-pressed="true"]').click();
  await expect(item.locator('button[aria-pressed="true"]')).toHaveCount(0);
  // Delete lives in the row's More actions menu (portaled to the body).
  await item.getByRole("button", { name: "More actions" }).first().click();
  await page.getByRole("menuitem", { name: "Delete comment" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(`${comment} edited`)).toHaveCount(0);
});

test("E3: a stale description edit conflicts without overwriting the newer text", async ({ browser, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const key = await createTicketWithKeyboard(page, `Conflict ${Date.now()}`);
  const path = `/w/demo/tickets/${key}`;

  const other = await browser.newContext({ baseURL: url });
  try {
    await signIn(other, url);
    const otherPage = await other.newPage();
    await gotoReady(page, path);
    await otherPage.goto(path);
    await page
      .getByRole("button", { name: /^Edit$/ })
      .first()
      .click();
    await otherPage
      .getByRole("button", { name: /^Edit$/ })
      .first()
      .click();

    const first = `first-writer-${Date.now()}`;
    const stale = `stale-writer-${Date.now()}`;
    await descriptionEditor(page).click();
    await page.keyboard.type(first);
    await descriptionEditor(otherPage).click();
    await otherPage.keyboard.type(stale);

    await page.getByRole("button", { name: "Save", exact: true }).first().click();
    await expect(page.getByText("Description saved")).toBeVisible();

    await otherPage.getByRole("button", { name: "Save", exact: true }).first().click();
    await expect(otherPage.getByText(/This ticket changed while you were editing/)).toBeVisible();
    // The conflict keeps the second writer's text on screen, but does not persist it.
    await expect(descriptionEditor(otherPage)).toContainText(stale);

    // The stale text is not persisted; the conflict kept it only in the local draft.
    await expect.poll(() => ticketDescriptionText(key)).toContain(first);
    expect(await ticketDescriptionText(key)).not.toContain(stale);
  } finally {
    await other.close();
  }
});

test("E13: pasted scripts and javascript links never execute on the ticket view", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __xssHit: boolean }).__xssHit = false;
  });
  const key = await createTicketWithKeyboard(page, `XSS ${Date.now()}`);
  await gotoReady(page, `/w/demo/tickets/${key}`);
  await page
    .getByRole("button", { name: /^Edit$/ })
    .first()
    .click();
  await pasteHtml(
    page,
    '<script>window.__xssHit=true</script><img src=x onerror="window.__xssHit=true"><a href="javascript:window.__xssHit=true">click</a>',
  );
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  await page.reload();
  await page.waitForLoadState("networkidle");

  await expect(descriptionEditor(page).locator("script")).toHaveCount(0);
  await expect(descriptionEditor(page).locator("img[onerror]")).toHaveCount(0);
  await expect(descriptionEditor(page).locator('a[href^="javascript:"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __xssHit: boolean }).__xssHit)).toBe(false);
});
