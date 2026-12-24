import { expect, type Page, test } from "playwright/test";
import { pageIdFromUrl } from "./fixtures";
import { gotoReady, signIn, signInAs } from "./helpers";

const WELCOME_PAGE = "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** Create a page in DOCS, type the marker in the editor, publish; returns the view URL. */
async function publishNewPage(page: Page, title: string, marker: string): Promise<string> {
  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill(title);
  await dialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await gotoReady(page, page.url());
  await page.locator(".ProseMirror").click();
  await page.keyboard.type(marker);
  await page.getByRole("button", { name: "Publish" }).first().click();
  const publishDialog = page.getByRole("dialog");
  await publishDialog.waitFor({ state: "visible" });
  await publishDialog.getByRole("button", { name: "Publish" }).click();
  await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });
  return page.url();
}

test("page reactions toggle with counts, views show in the meta line, and Print opens the print view", async ({ page }) => {
  await gotoReady(page, WELCOME_PAGE);

  // Only existing reactions show as pills; everything else comes from the React picker.
  const region = page.getByRole("region", { name: "Reactions" });
  await region.getByRole("button", { name: "React", exact: true }).click();
  await page.locator('[data-slot="popover-content"]').getByRole("button", { name: "React with 👍" }).click();
  const react = region.getByRole("button", { name: /^React 👍/ });
  await expect(react).toHaveAttribute("aria-pressed", "true");
  await expect(react).toContainText("1");
  await react.click();
  await expect(react).toHaveCount(0);

  await expect(page.getByText(/\d+ views?/)).toBeVisible();

  const popupPromise = page.waitForEvent("popup");
  await page.getByRole("button", { name: "More page actions" }).click();
  await page.getByRole("menuitem", { name: "Print page" }).click();
  const popup = await popupPromise;
  await popup.waitForURL(/\/print$/);
  await expect(popup.locator(".print-article")).toBeVisible();
  await expect(popup.locator(".print-article")).toContainText("Welcome");
});

test("restricting a page hides it from members without a grant until re-inherited", async ({ browser, baseURL, page }) => {
  const url = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const createDialog = page.getByRole("dialog", { name: "Create a page" });
  await createDialog.getByLabel("Name").fill(`Restricted ${stamp}`);
  await createDialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  const viewUrl = page.url().replace(/\/edit$/, "");
  await gotoReady(page, viewUrl);

  const openRestrict = async () => {
    await page.getByRole("button", { name: "More page actions" }).click();
    await page.getByRole("menuitem", { name: "Restrict access" }).click();
    return page.getByRole("dialog", { name: "Restrict access" });
  };

  // Restrict to the demo member only (view).
  const dialog = await openRestrict();
  await dialog.getByLabel("Inherit space access").click();
  await dialog.getByLabel("Access for Demo Member").click();
  await page.getByRole("option", { name: "Can view" }).click();
  await dialog.getByRole("button", { name: "Save restrictions" }).click();
  await expect(dialog).toBeHidden();

  const memberContext = await browser.newContext({ baseURL: url });
  const viewerContext = await browser.newContext({ baseURL: url });
  try {
    await signInAs(memberContext, url, "member@example.test");
    const memberPage = await memberContext.newPage();
    await gotoReady(memberPage, viewUrl);
    await expect(memberPage.getByRole("heading", { name: `Restricted ${stamp}` })).toBeVisible();

    await signInAs(viewerContext, url, "viewer@example.test");
    const viewerPage = await viewerContext.newPage();
    await gotoReady(viewerPage, viewUrl);
    await expect(viewerPage.getByRole("heading", { name: "Page not found" })).toBeVisible();
  } finally {
    await memberContext.close();
    await viewerContext.close();
  }

  // Re-inheriting makes the page visible to everyone in the space again.
  const again = await openRestrict();
  await again.getByLabel("Inherit space access").click();
  await again.getByRole("button", { name: "Save restrictions" }).click();
  await expect(again).toBeHidden();
});

test("C6: Duplicate page copies published content to a (copy) sibling and navigates to it", async ({ page }) => {
  const stamp = Date.now();
  const title = `Duplicate me ${stamp}`;
  const viewUrl = await publishNewPage(page, title, `duplicate marker ${stamp}`);
  const originalId = pageIdFromUrl(viewUrl);

  await page.getByRole("button", { name: "More page actions" }).click();
  await page.getByRole("menuitem", { name: "Duplicate page" }).click();

  await expect(page).not.toHaveURL(new RegExp(originalId));
  await expect(page.getByRole("heading", { name: `${title} (copy)` })).toBeVisible();
  await expect(page.getByText(`duplicate marker ${stamp}`).first()).toBeVisible();
  expect(pageIdFromUrl(page.url())).not.toBe(originalId);
});

test("uploading an attachment to a wiki page lists it, persists across reload, and exposes a download link", async ({ page }) => {
  const stamp = Date.now();
  const viewUrl = await publishNewPage(page, `Page files ${stamp}`, `files probe ${stamp}`);
  const name = `notes-${stamp}.txt`;

  // Attachments is a folded section whose body always holds the dropzone (a wiki
  // page has no separate add button): open the section, then feed the input.
  await page.getByRole("button", { name: "Attachments" }).click();
  await page
    .locator('[data-slot="attachment-dropzone"] input[type="file"]')
    .setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from("hello wiki") });
  // The queue reports the finished upload; "{name} attached" is an unused string.
  await expect(page.getByText("Uploaded", { exact: true }).first()).toBeVisible();
  // The row's download control is a button (aria-label), not a link.
  await expect(page.getByRole("button", { name: `Download ${name}` })).toBeVisible();

  await gotoReady(page, viewUrl);
  await expect(page.getByText(name)).toBeVisible();
});

test("C4: the On this page outline lists headings, clicking sets aria-current and hash, copy-link buttons appear", async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill(`Headings ${stamp}`);
  await dialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await gotoReady(page, page.url());

  const addHeading = async (text: string) => {
    await page.locator(".ProseMirror").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.press("Enter");
    await page.keyboard.type(text);
    await page.getByRole("button", { name: "Normal text" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Heading 2" }).click();
    await expect(page.locator(".ProseMirror h2").filter({ hasText: text }).last()).toBeVisible();
  };
  await addHeading("Alpha section");
  await addHeading("Beta section");
  await addHeading("Beta section");

  await page.getByRole("button", { name: "Publish" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });

  // Two responsive copies render; the second is the xl-visible sidebar.
  const outline = page.locator('[data-slot="outline"][data-variant="sidebar"]').last();
  await expect(outline).toBeVisible();
  await expect(outline.getByRole("button", { name: "Alpha section" })).toBeVisible();
  await expect(outline.getByRole("button", { name: "Beta section" })).toHaveCount(2);

  await outline.getByRole("button", { name: "Beta section" }).nth(1).click();
  await expect(outline.getByRole("button", { name: "Beta section" }).nth(1)).toHaveAttribute("aria-current", "location");
  await expect(page).toHaveURL(/#beta-section-2$/);

  await page.locator(".wiki-prose h2").nth(1).hover();
  await expect(page.locator("button[data-heading-anchor]").first()).toBeVisible();
});

test("Related tickets links an ticket from the picker, and the page downloads as Markdown", async ({ page }) => {
  const stamp = Date.now();
  const title = `Page meta ${stamp}`;
  const marker = `meta marker ${stamp}`;
  const viewUrl = await publishNewPage(page, title, marker);

  // Add an ticket without entering the editor. The section opens from its header and
  // the search is enabled (and enabled only) once it is open; the field is a combobox.
  await page.getByRole("button", { name: "Related tickets" }).click();
  const related = page.locator('[data-slot="collapsible-section"]', { hasText: "Related tickets" });
  const search = page.locator('[data-slot="ticket-search"]');
  // A bare key substring-matches every DEMO-2xx; the title matches only DEMO-2.
  await search.getByRole("combobox").fill("Set up the demo workspace");
  // Result rows are role="option" buttons, so they are not role="button".
  await search.getByRole("option").filter({ hasText: "Set up the demo workspace" }).click();
  await expect(page.getByText(/Linked DEMO-2/)).toBeVisible({ timeout: 10_000 });
  await expect(related.getByText("DEMO-2").first()).toBeVisible();

  // The "..." menu offers the Markdown download, and the route serves it.
  await page.getByRole("button", { name: "More page actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Download Markdown" })).toBeVisible();
  await page.keyboard.press("Escape");

  const response = await page.request.get(`${viewUrl}/export`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-disposition"]).toContain("attachment");
  const markdown = await response.text();
  expect(markdown).toContain(`# ${title}`);
  expect(markdown).toContain(marker);
});
