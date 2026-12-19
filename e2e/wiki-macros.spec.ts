import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("TOC and child-pages macros insert from the toolbar and render on publish", async ({ page }) => {
  const title = `Macros ${Date.now()}`;
  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill(title);
  await dialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/, { timeout: 15_000 });
  await gotoReady(page, page.url());

  // A heading first, so the TOC has an entry (the "## " input rule makes it an H2).
  await page.locator(".ProseMirror").click();
  await page.keyboard.type("## Macro heading");
  await expect(page.locator(".ProseMirror h2")).toHaveText("Macro heading");
  await page.keyboard.press("Enter");

  const toolbar = page.locator('[data-slot="wiki-toolbar"]');
  const insertMacro = async (name: string) => {
    await toolbar.getByRole("button", { name: "Insert", exact: true }).click();
    await page.getByRole("menuitem", { name }).click();
    // The menu returns focus to its trigger: click back into the document before
    // pressing keys, or Enter would re-open the menu.
    await page.locator(".ProseMirror").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.press("Enter");
  };
  await insertMacro("Table of contents");
  await insertMacro("Child pages");

  // The editor shows the live TOC and the child-pages placeholder.
  const editorToc = page.locator(".ProseMirror [data-toc-macro]");
  await expect(editorToc).toBeVisible();
  await expect(editorToc).toContainText("Macro heading");
  await expect(page.locator(".ProseMirror [data-child-pages-macro]")).toBeVisible();

  await page.getByRole("button", { name: "Publish" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });

  // Published: the TOC links to the heading's anchor and the child list renders.
  const publishedToc = page.locator(".wiki-prose [data-toc-macro]");
  await expect(publishedToc.locator('a[href="#macro-heading"]')).toHaveText("Macro heading");
  await expect(page.locator(".wiki-prose [data-child-pages-macro]")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Macro heading" })).toHaveAttribute("id", "macro-heading");
});
