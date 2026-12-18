import { expect, type Page, test } from "playwright/test";
import { createIssueWithKeyboard, gotoReady, signIn } from "./helpers";

/**
 * One spec per surface for the shared editor features: issue description,
 * comment thread, and the page editor's capability presets. Needs the dev
 * stack and the seeded demo workspace (DEMO-2 is "Set up the demo workspace").
 */

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

const DESCRIPTION_EDITOR = '[data-slot="editor-shell"] .ProseMirror';

/** Type `#DEMO-2` in the focused editor and pick the first suggestion. */
async function pickIssueWithHash(page: Page) {
  await page.keyboard.type("#DEMO-2");
  const suggestions = page.getByRole("listbox").getByRole("option").first();
  await expect(suggestions).toBeVisible({ timeout: 10_000 });
  await suggestions.click();
}

test("issue description: table, panel and issue chip survive save and reload", async ({ page }) => {
  const key = await createIssueWithKeyboard(page, `Editor parity ${Date.now()}`);
  await gotoReady(page, `/w/demo/issues/${key}`);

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
  await expect(page.getByRole("option", { name: "Table" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(editor.locator("table")).toBeVisible();

  // The `/` rule: mid-line text such as a path must not open the menu.
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("see src/foo");
  await expect(page.getByRole("option", { name: "Panel" })).toHaveCount(0);
  await page.keyboard.press("Enter");

  // `#` shortcut inserts an issue chip.
  await pickIssueWithHash(page);
  await expect(editor.locator("[data-issue]")).toContainText("DEMO-2");

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Description saved")).toBeVisible();
  await expect(page.getByText("Invalid input")).toHaveCount(0);

  await page.reload();
  const reloaded = page.locator(DESCRIPTION_EDITOR);
  await expect(reloaded.locator('[data-panel="info"]')).toContainText("Careful text");
  await expect(reloaded.locator("table")).toBeVisible();
  await expect(reloaded.locator("[data-issue]")).toContainText("DEMO-2");
  await expect(reloaded).toContainText("src/foo");
});

test("comment: a # chip and an emoji post, show in the thread and a reply, and survive an edit", async ({ page }) => {
  const key = await createIssueWithKeyboard(page, `Comment chip ${Date.now()}`);
  await gotoReady(page, `/w/demo/issues/${key}`);

  const stamp = Date.now();
  const composer = page.getByRole("textbox", { name: "Write a comment" }).first();
  await composer.click();
  await page.keyboard.type(`see ${stamp} `);
  await pickIssueWithHash(page);
  await page.keyboard.type(" thanks :smile");
  const emoji = page.getByRole("option", { name: /:smile/ }).first();
  await expect(emoji).toBeVisible();
  await emoji.click();
  await page.getByRole("button", { name: "Comment", exact: true }).click();

  // The chip stays visible after posting; it used to vanish from the thread.
  const thread = page.locator("main");
  const posted = thread.locator("[data-issue]").filter({ hasText: "DEMO-2" });
  await expect(posted.first()).toBeVisible();
  await expect(thread.getByText(`see ${stamp}`)).toBeVisible();
  await expect(thread.getByText("😄").first()).toBeVisible();

  // A reply can hold a chip too.
  await thread.getByRole("button", { name: "Reply to comment" }).first().click();
  const reply = page.getByRole("textbox", { name: "Write a comment" }).last();
  await reply.click();
  await page.keyboard.type(`reply ${stamp} `);
  await pickIssueWithHash(page);
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(thread.getByText(`reply ${stamp}`)).toBeVisible();
  await expect(thread.locator("[data-issue]").filter({ hasText: "DEMO-2" })).toHaveCount(2);

  // After editing the comment the chip is still there.
  await thread.getByRole("button", { name: "Edit comment" }).first().click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" edited");
  await thread.getByRole("button", { name: "Save", exact: true }).click();
  await expect(thread.getByText("edited").first()).toBeVisible();
  await expect(thread.locator("[data-issue]").filter({ hasText: "DEMO-2" }).first()).toBeVisible();

  // Reload: the stored comment still renders the chip.
  await page.reload();
  await expect(page.locator("main [data-issue]").filter({ hasText: "DEMO-2" }).first()).toBeVisible();
});

test("comment: a comment that is only an issue chip posts", async ({ page }) => {
  const key = await createIssueWithKeyboard(page, `Chip only ${Date.now()}`);
  await gotoReady(page, `/w/demo/issues/${key}`);

  const composer = page.getByRole("textbox", { name: "Write a comment" }).first();
  await composer.click();
  await pickIssueWithHash(page);
  await page.getByRole("button", { name: "Comment", exact: true }).click();

  await expect(page.getByText(/comment is empty/i)).toHaveCount(0);
  await expect(page.locator("main [data-issue]").filter({ hasText: "DEMO-2" }).first()).toBeVisible();
});
