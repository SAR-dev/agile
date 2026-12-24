import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, type Page, test } from "playwright/test";
import { createTicketWithKeyboard, gotoReady, signIn } from "./helpers";

/**
 * One spec per surface for the shared editor features: ticket description,
 * comment thread, and the page editor's capability presets. Needs the dev
 * stack and the seeded demo workspace (DEMO-2 is "Set up the demo workspace").
 */

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

const DESCRIPTION_EDITOR = '[data-slot="editor-shell"] .ProseMirror';

/** Type `#DEMO-2` in the focused editor and pick the first suggestion. */
async function pickTicketWithHash(page: Page) {
  await page.keyboard.type("#DEMO-2");
  const suggestions = page.getByRole("listbox").getByRole("option").first();
  await expect(suggestions).toBeVisible({ timeout: 10_000 });
  await suggestions.click();
}

test("ticket description: table, panel and ticket chip survive save and reload", async ({ page }) => {
  const key = await createTicketWithKeyboard(page, `Editor parity ${Date.now()}`);
  await gotoReady(page, `/w/demo/tickets/${key}`);

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.locator(DESCRIPTION_EDITOR);
  await editor.click();

  // Slash menu: panel, then table, each on its own empty line.
  await page.keyboard.type("/pan");
  await expect(page.getByRole("option", { name: "Panel" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(editor.locator('[data-panel="info"]')).toBeVisible();
  await page.keyboard.type("Careful text");
  // Leave the panel: ArrowDown at the end may not exit, so use the document end.
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");

  await page.keyboard.type("/tab");
  // "Table of contents" shares the prefix, so the match has to be exact.
  await expect(page.getByRole("option", { name: "Table", exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(editor.locator("table")).toBeVisible();

  // The `/` rule: mid-line text such as a path must not open the menu.
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("see src/foo");
  await expect(page.getByRole("option", { name: "Panel" })).toHaveCount(0);
  await page.keyboard.press("Enter");

  // `#` shortcut inserts an ticket chip.
  await pickTicketWithHash(page);
  await expect(editor.locator("[data-ticket]")).toContainText("DEMO-2");

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Description saved")).toBeVisible();
  await expect(page.getByText("Invalid input")).toHaveCount(0);

  await page.reload();
  const reloaded = page.locator(DESCRIPTION_EDITOR);
  await expect(reloaded.locator('[data-panel="info"]')).toContainText("Careful text");
  await expect(reloaded.locator("table")).toBeVisible();
  await expect(reloaded.locator("[data-ticket]")).toContainText("DEMO-2");
  await expect(reloaded).toContainText("src/foo");
});

test("comment: a # chip and an emoji post, show in the thread and a reply, and survive an edit", async ({ page }) => {
  const key = await createTicketWithKeyboard(page, `Comment chip ${Date.now()}`);
  await gotoReady(page, `/w/demo/tickets/${key}`);

  const stamp = Date.now();
  const composer = page.getByRole("textbox", { name: "Write a comment" }).first();
  await composer.click();
  await page.keyboard.type(`see ${stamp} `);
  await pickTicketWithHash(page);
  await page.keyboard.type(" thanks :smile");
  const emoji = page.getByRole("option", { name: /:smile/ }).first();
  await expect(emoji).toBeVisible();
  await emoji.click();
  await page.getByRole("button", { name: "Comment", exact: true }).click();

  // The chip stays visible after posting; it used to vanish from the thread.
  const thread = page.locator("main");
  const posted = thread.locator("[data-ticket]").filter({ hasText: "DEMO-2" });
  await expect(posted.first()).toBeVisible();
  await expect(thread.getByText(`see ${stamp}`)).toBeVisible();
  await expect(thread.getByText("😄").first()).toBeVisible();

  // A reply can hold a chip too.
  await thread.getByRole("button", { name: "Reply to comment" }).first().click();
  const reply = page.getByRole("textbox", { name: "Write a comment" }).last();
  await reply.click();
  await page.keyboard.type(`reply ${stamp} `);
  await pickTicketWithHash(page);
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(thread.getByText(`reply ${stamp}`)).toBeVisible();
  await expect(thread.locator("[data-ticket]").filter({ hasText: "DEMO-2" })).toHaveCount(2);

  // After editing the comment the chip is still there. Edit moved into the row's
  // More actions menu (portaled to the body); scope to this comment's own row,
  // because `main` also matches the reply and every older comment.
  const rootRow = page.getByRole("article").filter({ hasText: `see ${stamp}` });
  await rootRow.getByRole("button", { name: "More actions" }).first().click();
  await page.getByRole("menuitem", { name: "Edit comment" }).click();
  // Focus the editor first: with focus left on the menu trigger the keystrokes go
  // to the page's single-key shortcuts instead of the comment.
  await rootRow.getByRole("textbox", { name: "Edit comment" }).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" edited");
  await rootRow.getByRole("button", { name: "Save", exact: true }).click();
  // The row also carries the "(edited)" marker, so assert on the comment body.
  await expect(rootRow.locator("p", { hasText: `see ${stamp}` })).toContainText("edited");
  await expect(thread.locator("[data-ticket]").filter({ hasText: "DEMO-2" }).first()).toBeVisible();

  // Reload: the stored comment still renders the chip.
  await page.reload();
  await expect(page.locator("main [data-ticket]").filter({ hasText: "DEMO-2" }).first()).toBeVisible();
});

test("comment: a comment that is only an ticket chip posts", async ({ page }) => {
  const key = await createTicketWithKeyboard(page, `Chip only ${Date.now()}`);
  await gotoReady(page, `/w/demo/tickets/${key}`);

  const composer = page.getByRole("textbox", { name: "Write a comment" }).first();
  await composer.click();
  await pickTicketWithHash(page);
  await page.getByRole("button", { name: "Comment", exact: true }).click();

  await expect(page.getByText(/comment is empty/i)).toHaveCount(0);
  await expect(page.locator("main [data-ticket]").filter({ hasText: "DEMO-2" }).first()).toBeVisible();
});

test("create-ticket dialog: a typed description survives onto the created ticket", async ({ page }) => {
  await gotoReady(page, "/w/demo/p/DEMO/board");
  await page.keyboard.press("c");
  const dialog = page.getByRole("dialog", { name: /New ticket in/ });
  await dialog.waitFor({ state: "visible" });
  const stamp = Date.now();
  await dialog.getByLabel("Summary").fill(`Dialog editor ${stamp}`);

  // The create modal dropped its rich editor (cfa36e9): the description is plain
  // text here; slash commands and # chips live on the ticket page's editor.
  const description = `Dialog description ${stamp}`;
  await dialog.getByLabel("Description").fill(description);

  await dialog.getByRole("button", { name: "Create ticket" }).click();
  await expect(dialog).toBeHidden();
  const toast = page.getByText(/DEMO-\d+ created/);
  await expect(toast).toBeVisible();
  const key = /DEMO-\d+/.exec((await toast.textContent()) ?? "")?.[0];
  expect(key).toBeTruthy();

  await gotoReady(page, `/w/demo/tickets/${key}`);
  await expect(page.locator(DESCRIPTION_EDITOR)).toContainText(description);
});

test("template editor: hides upload and ticket inserts, embeds a pasted URL, saves table and panel", async ({ page }) => {
  const name = `Template ${Date.now()}`;
  await gotoReady(page, "/w/demo/wiki/DOCS/settings");
  // The name field lives in the create form, which the section header opens.
  await page.getByRole("button", { name: "Create template" }).click();
  await page.locator("#template-name").fill(name);
  await page.getByRole("button", { name: "Create template" }).click();
  await page.locator("li").filter({ hasText: name }).getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/templates\/[0-9a-f-]+\/edit$/, { timeout: 15_000 });

  const editor = page.locator('[data-slot="page-editor"] .ProseMirror');
  const toolbar = page.locator('[data-slot="wiki-toolbar"]');
  // No attachment parent and no ticket picker: those controls are not offered.
  for (const label of ["Insert image", "Diagram", "Sketch", "Insert video", "Insert audio", "Ticket"]) {
    await expect(toolbar.getByRole("button", { name: label, exact: true })).toHaveCount(0);
  }

  // The slash menu follows the same capabilities.
  await editor.click();
  await page.keyboard.type("/");
  await expect(page.getByRole("option", { name: "Table", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "Panel" })).toBeVisible();
  for (const label of ["Video", "Audio", "Ticket", "Diagram", "Sketch"]) {
    await expect(page.getByRole("option", { name: label, exact: true })).toHaveCount(0);
  }
  await page.keyboard.press("Escape");

  // URL paste still becomes an embed card: it needs no attachment parent.
  const ogServer = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(
      `<!doctype html><html><head><title>Fallback</title>` +
        `<meta property="og:title" content="Template embed">` +
        `<meta property="og:description" content="Embedded in a template">` +
        `</head><body>x</body></html>`,
    );
  });
  await new Promise<void>((resolve) => ogServer.listen(0, "127.0.0.1", resolve));
  const ogUrl = `http://127.0.0.1:${(ogServer.address() as AddressInfo).port}/page`;
  try {
    await editor.click();
    await page.evaluate((url) => {
      const transfer = new DataTransfer();
      transfer.setData("text/plain", url);
      document
        .querySelector(".ProseMirror")
        ?.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
    }, ogUrl);
    const embed = editor.locator("[data-link-embed]");
    await expect(embed).toBeVisible({ timeout: 15_000 });
    await expect(embed).toContainText("Template embed");
  } finally {
    ogServer.close();
  }

  // Panel and table save and come back after a reload.
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/pan");
  await page.keyboard.press("Enter");
  await expect(editor.locator('[data-panel="info"]')).toBeVisible();
  await page.keyboard.type("Template panel text");
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/tab");
  await page.keyboard.press("Enter");
  await expect(editor.locator("table")).toBeVisible();

  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Template saved")).toBeVisible();
  await page.reload();
  const reloaded = page.locator('[data-slot="page-editor"] .ProseMirror');
  await expect(reloaded.locator('[data-panel="info"]')).toContainText("Template panel text");
  await expect(reloaded.locator("table")).toBeVisible();
  await expect(reloaded.locator("[data-link-embed]")).toBeVisible();
});

test("ticket description: a video inserts from the toolbar and survives save and reload", async ({ page }) => {
  const key = await createTicketWithKeyboard(page, `Video description ${Date.now()}`);
  await gotoReady(page, `/w/demo/tickets/${key}`);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.locator(DESCRIPTION_EDITOR);
  await editor.click();
  await page
    .locator('[data-slot="editor-shell"] input[type="file"][accept="video/*"]')
    .first()
    .setInputFiles("public/showcase/sample-video.webm");
  await expect(editor.locator("[data-video-node]")).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Description saved")).toBeVisible();
  await page.reload();
  await expect(page.locator(DESCRIPTION_EDITOR).locator("[data-video-node]")).toBeVisible();
});
