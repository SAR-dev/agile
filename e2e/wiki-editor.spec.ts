import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("wiki page editor: collapsed tree, title, heading style, slash panel, publish and view parity", async ({ page }) => {
  const title = `Editor canvas ${Date.now()}`;

  // Create a blank page; creation lands in the editor.
  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill(title);
  await dialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  // Full load so no previous-route DOM lingers from the soft navigation.
  await gotoReady(page, page.url());

  // The page tree lives in the shell sidebar (xl+) and marks the page being edited.
  const tree = page.getByRole("navigation", { name: "Pages" }).first();
  await expect(tree).toBeVisible();
  await expect(tree.getByRole("treeitem", { name: title, exact: true })).toHaveAttribute("aria-current", "page");

  // Borderless title (still reachable by its label) and body text.
  await page.getByLabel("Page title").fill(title);
  await page.locator(".ProseMirror").click();
  await page.keyboard.type("Intro paragraph");
  await page.keyboard.press("Enter");

  // Text-style dropdown turns the line into a Heading 2.
  await page.getByRole("button", { name: "Normal text" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Heading 2" }).click();
  await page.locator(".ProseMirror h2").click();
  await page.keyboard.type("Section heading");
  await expect(page.locator(".ProseMirror h2")).toHaveText("Section heading");

  // Slash menu inserts a panel on the new empty line.
  await page.keyboard.press("Enter");
  await page.keyboard.type("/pan");
  await expect(page.getByRole("option", { name: "Panel" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-panel="info"]')).toBeVisible();
  await page.locator('[data-panel="info"] p').first().click();
  await page.keyboard.type("Careful text");
  await expect(page.locator('[data-panel="info"]')).toContainText("Careful text");

  // Full-width toggle is a pressed-state switch.
  await page.getByRole("button", { name: "Full width" }).click();
  await expect(page.getByRole("button", { name: "Full width" })).toHaveAttribute("aria-pressed", "true");

  // Publish, then the published view renders the same heading and panel.
  await page.getByRole("button", { name: "Publish" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });

  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.locator(".wiki-prose h2")).toHaveText("Section heading");
  await expect(page.locator('.wiki-prose [data-panel="info"]')).toContainText("Careful text");
  await expect(page.locator('.wiki-prose [data-panel="info"]')).toBeVisible();
});

test("selection bubble menu bolds, the slash menu inserts a divider, and + Insert adds a table", async ({ page }) => {
  const title = `Editor menus ${Date.now()}`;
  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill(title);
  await dialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await gotoReady(page, page.url());

  await page.locator(".ProseMirror").click();
  await page.keyboard.type("Bold me");
  await page.keyboard.press("Control+A");

  // Formatting lives in the selection bubble menu (no fixed toolbar).
  const bold = page.getByRole("button", { name: "Bold", exact: true });
  await expect(bold).toBeVisible();
  await bold.click();
  await expect(page.locator(".ProseMirror strong")).toHaveText("Bold me");

  // Slash menu: a narrow query keeps Divider the only match, so Enter picks it.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/div");
  await expect(page.getByRole("option", { name: "Divider" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator(".ProseMirror hr")).toBeVisible();

  // "/" slash menu inserts a table (no fixed toolbar).
  await page.locator(".ProseMirror").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/table");
  await page.getByRole("option", { name: "Table", exact: true }).click();
  await expect(page.locator(".ProseMirror table")).toBeVisible();

  // Everything above also survives publish + sanitize on the view page.
  await page.getByRole("button", { name: "Publish" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });
  await expect(page.locator(".wiki-prose strong")).toHaveText("Bold me");
  await expect(page.locator(".wiki-prose hr")).toBeVisible();
  await expect(page.locator(".wiki-prose table")).toBeVisible();
});

test("slash Ticket inserts a live ticket chip that publishes with title and status", async ({ page }) => {
  const title = `Ticket macro ${Date.now()}`;
  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const createDialog = page.getByRole("dialog", { name: "Create a page" });
  await createDialog.getByLabel("Name").fill(title);
  await createDialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await gotoReady(page, page.url());

  await page.locator(".ProseMirror").click();
  await page.keyboard.type("/tic");
  await expect(page.getByRole("option", { name: "Ticket" })).toBeVisible();
  await page.keyboard.press("Enter");

  const picker = page.getByRole("dialog", { name: "Insert ticket" });
  // A bare key substring-matches every DEMO-2xx and DEMO-2 sorts out of the capped
  // result list; the title matches only the ticket this test means.
  await picker.getByLabel("Search tickets by key or title").fill("Set up the demo workspace");
  // The picker is a combobox: results are listbox options, not buttons.
  const row = picker.getByRole("option", { name: /Set up the demo workspace/ });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.click();
  await expect(page.locator(".ProseMirror [data-ticket]")).toBeVisible();
  await expect(page.locator(".ProseMirror [data-ticket]")).toContainText("DEMO-2");

  await page.getByRole("button", { name: "Publish" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });
  const chip = page.locator(".wiki-prose [data-ticket]");
  await expect(chip).toBeVisible();
  await expect(chip).toContainText("DEMO-2");
  await expect(chip).toContainText("Set up the demo workspace");
  await expect(chip).not.toHaveClass(/is-missing/);
});

test("pasting a bare URL inserts a link embed card that publishes", async ({ page }) => {
  // Loopback OG page: the app server fetches it (the e2e env allows private
  // network fetches, see AI_ALLOW_PRIVATE_NETWORK in CI/dev env).
  const ogServer = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(
      `<!doctype html><html><head><title>Fallback</title>` +
        `<meta property="og:title" content="OG Embed Title">` +
        `<meta property="og:description" content="An embedded link preview">` +
        `</head><body>x</body></html>`,
    );
  });
  await new Promise<void>((resolve) => ogServer.listen(0, "127.0.0.1", resolve));
  const ogUrl = `http://127.0.0.1:${(ogServer.address() as AddressInfo).port}/page`;

  try {
    const title = `Link embed ${Date.now()}`;
    await gotoReady(page, "/w/demo/wiki/DOCS");
    await page.getByRole("button", { name: "Create page" }).first().click();
    const createDialog = page.getByRole("dialog", { name: "Create a page" });
    await createDialog.getByLabel("Name").fill(title);
    await createDialog.getByRole("button", { name: "Create page" }).click();
    await expect(page).toHaveURL(/\/edit$/);
    await gotoReady(page, page.url());

    await page.locator(".ProseMirror").click();
    await page.evaluate((url) => {
      const transfer = new DataTransfer();
      transfer.setData("text/plain", url);
      document
        .querySelector(".ProseMirror")
        ?.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
    }, ogUrl);
    const embed = page.locator(".ProseMirror [data-link-embed]");
    await expect(embed).toBeVisible({ timeout: 15_000 });
    await expect(embed).toContainText("OG Embed Title");

    await page.getByRole("button", { name: "Publish" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
    await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });
    const published = page.locator(".wiki-prose [data-link-embed]");
    await expect(published).toBeVisible();
    await expect(published).toContainText("OG Embed Title");
    await expect(published).toContainText("An embedded link preview");
  } finally {
    ogServer.close();
  }
});

test("A7: Save as template in the editor, then Insert template into a blank page", async ({ page }) => {
  const stamp = Date.now();
  const marker = `template body ${stamp}`;
  const templateName = `E2E template ${stamp}`;

  const createBlank = async (title: string) => {
    await gotoReady(page, "/w/demo/wiki/DOCS");
    await page.getByRole("button", { name: "Create page" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Create a page" });
    await dialog.getByLabel("Name").fill(title);
    await dialog.getByRole("button", { name: "Create page" }).click();
    await expect(page).toHaveURL(/\/edit$/);
    await gotoReady(page, page.url());
  };

  await createBlank(`Template source ${stamp}`);
  await page.locator(".ProseMirror").click();
  await page.keyboard.type(marker);

  await page.getByRole("button", { name: "More editor actions" }).click();
  await page.getByRole("menuitem", { name: "Save as template" }).click();
  const saveDialog = page.getByRole("dialog", { name: "Save as template" });
  await saveDialog.getByLabel("Template name").fill(templateName);
  await saveDialog.getByRole("button", { name: "Save as template" }).click();
  await expect(page.getByText("Template saved")).toBeVisible();

  await page.getByRole("button", { name: "Publish" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });

  await createBlank(`Template target ${stamp}`);
  await page.getByRole("button", { name: "More editor actions" }).click();
  await page.getByRole("menuitem", { name: "Insert template" }).click();
  const insertDialog = page.getByRole("dialog", { name: "Insert template" });
  await insertDialog.getByRole("button", { name: new RegExp(templateName) }).click();
  await insertDialog.getByRole("button", { name: "Insert", exact: true }).click();
  await expect(page.locator(".ProseMirror")).toContainText(marker);

  await page.getByRole("button", { name: "Publish" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });
  // The editor keeps its own .wiki-prose element in the DOM during the
  // navigation transition, so select the published page content specifically.
  await expect(page.locator(".wiki-prose:not(.mt-2)")).toContainText(marker);
});
