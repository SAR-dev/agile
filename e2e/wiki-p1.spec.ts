import { expect, test } from "playwright/test";
import { SEED_IDS } from "../db/seed-ids";
import { linkPageToTicket, pageTicketRefs, setPageTicketLink } from "./fixtures";
import { createTicketWithKeyboard, gotoReady, signIn } from "./helpers";

const PAGE_ID = SEED_IDS.page;
const PAGE_URL = `/w/demo/wiki/DOCS/${PAGE_ID}`;

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("G5: wiki page comments can be added, replied to and resolved", async ({ page }) => {
  await gotoReady(page, PAGE_URL);
  const comment = `Page comment ${Date.now()}`;
  await page.getByLabel("Write a comment").fill(comment);
  await page.locator("#comments").getByRole("button", { name: "Comment", exact: true }).click();
  await expect(page.getByText("Comment added")).toBeVisible();

  // Scope to the comment row: the composer and the actions are siblings of the text,
  // so the text's parent does not contain them.
  const thread = page.locator('#comments [data-slot="comment-item"]').filter({ hasText: comment });
  await thread.getByRole("button", { name: /^Reply/ }).click();
  await thread.getByRole("textbox", { name: "Write a reply" }).fill("A reply");
  // The composer's submit carries the reply label, not "Send reply".
  await thread.getByRole("button", { name: "Reply", exact: true }).click();
  await expect(page.getByText("Reply added")).toBeVisible();

  // Closing moved into the row's More actions menu (portaled to the body).
  await thread.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Close thread" }).click();
  await expect(page.getByText("Thread closed")).toBeVisible();
});

test("G6: a linked ticket shows Mentioned in and the wiki page shows a live chip", async ({ page }) => {
  const key = await createTicketWithKeyboard(page, `Mentioned ${Date.now()}`);
  const title = `Ref page ${Date.now()}`;
  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill(title);
  await dialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  const pageId = /\/wiki\/[A-Z0-9]+\/([0-9a-f-]+)\/edit/.exec(page.url())?.[1] ?? "";

  await page.getByRole("button", { name: "Publish" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page).not.toHaveURL(/\/edit/, { timeout: 15_000 });

  // Seed what publishing a KEY link produces: a link mark in the version and
  // the resolved page_ticket_refs row. (Chip authoring has no editor UI yet.)
  await setPageTicketLink(pageId, key);
  await linkPageToTicket(pageId, key);
  expect(await pageTicketRefs(pageId)).toHaveLength(1);

  await gotoReady(page, `/w/demo/wiki/DOCS/${pageId}?fresh=${Date.now()}`);
  await page.reload();
  // Related tickets is a collapsible section now: its title is a span, not a heading.
  const related = page.locator('[data-slot="collapsible-section"]').filter({ hasText: "Related tickets" });
  await expect(related).toBeVisible();
  await expect(related.getByText(key).first()).toBeVisible();

  await gotoReady(page, `/w/demo/tickets/${key}`);
  await expect(page.getByRole("heading", { name: "Mentioned in" })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
});

test("G9: a wiki draft autosaves, survives reload and can be discarded", async ({ page }) => {
  await gotoReady(page, `${PAGE_URL}/edit`);
  const title = `Draft title ${Date.now()}`;
  await page.getByLabel("Page title").fill(title);
  const indicator = page.locator('[data-slot="draft-saved-indicator"]');
  await expect(indicator).toHaveAttribute("data-state", "unsaved");
  await expect(indicator).toContainText("Saved", { timeout: 10_000 });

  await page.reload();
  await expect(page.getByText("You resumed an unsaved draft")).toBeVisible();
  await expect(page.getByLabel("Page title")).toHaveValue(title);

  await page.getByRole("button", { name: "More editor actions" }).click();
  await page.getByRole("menuitem", { name: "Discard draft" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard draft" }).click();
  await expect(page.getByText("Draft discarded")).toBeVisible();
  await gotoReady(page, `${PAGE_URL}/edit?fresh=${Date.now()}`);
  await expect(page.getByLabel("Page title")).not.toHaveValue(title);
});

async function createSpace(page: import("playwright/test").Page): Promise<string> {
  const key = `W${Date.now().toString().slice(-5)}`;
  await gotoReady(page, "/w/demo/wiki");
  await page.getByRole("button", { name: "Create space" }).click();
  const dialog = page.getByRole("dialog", { name: "Create space" });
  await dialog.getByLabel("Name").fill("P1 Space");
  await dialog.getByLabel("Key").fill(key);
  await dialog.getByRole("button", { name: "Create space" }).click();
  await expect(page.getByText(`Space ${key} created`)).toBeVisible();
  return key;
}

test("G7: pages can be moved, archived and restored, and a space can be archived and restored", async ({ page }) => {
  const key = await createSpace(page);
  const spaceUrl = `/w/demo/wiki/${key}`;

  await gotoReady(page, spaceUrl);
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill("Child page");
  await dialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  const pageId = /\/wiki\/[A-Z0-9]+\/([0-9a-f-]+)\/edit/.exec(page.url())?.[1] ?? "";

  await gotoReady(page, spaceUrl);
  await expect(page.getByRole("navigation", { name: "Pages" }).getByRole("treeitem", { name: "Child page", exact: true })).toBeVisible();

  // Page actions live on the page view, not the overview.
  await gotoReady(page, `${spaceUrl}/${pageId}`);
  await page.getByLabel("More page actions").first().click();
  await page.getByRole("menuitem", { name: "Move page…" }).click();
  const move = page.getByRole("dialog", { name: "Move page" });
  await move.getByLabel("Target parent page").click();
  await page.getByRole("option", { name: "No parent (top level)" }).click();
  await move.getByRole("button", { name: "Move page" }).click();
  await expect(page.getByText("Page moved")).toBeVisible();

  await page.getByLabel("More page actions").first().click();
  await page.getByRole("menuitem", { name: "Archive page" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("Page archived")).toBeVisible();

  await gotoReady(page, `${spaceUrl}/settings`);
  const archivedRow = page.getByRole("button", { name: "Restore" }).first();
  await archivedRow.click();
  await expect(page.getByText(/Restored/).first()).toBeVisible();

  await gotoReady(page, `${spaceUrl}/settings`);
  await page.getByRole("button", { name: "Archive space" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Archive space" }).click();
  await expect(page).toHaveURL(/\/wiki$/);

  await gotoReady(page, `${spaceUrl}/settings`);
  await page.getByRole("button", { name: "Restore space" }).click();
  await expect(page.getByText("Space restored")).toBeVisible();
});

test("G8: a custom template can be created and used for a new page", async ({ page }) => {
  const key = await createSpace(page);
  const spaceUrl = `/w/demo/wiki/${key}`;
  const name = `Test template ${Date.now()}`;

  await gotoReady(page, `${spaceUrl}/settings`);
  await page.getByRole("button", { name: "Create template" }).click();
  await page.getByLabel("Template name").fill(name);
  await page.getByRole("button", { name: "Create template" }).click();
  await expect(page.getByText(`Template “${name}” created`)).toBeVisible();

  await gotoReady(page, spaceUrl);
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill("From template");
  await dialog.getByRole("button", { name: new RegExp(name) }).click();
  await dialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/edit\?template=/);
});
