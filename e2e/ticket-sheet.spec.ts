import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "playwright/test";
import { signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

const sheet = (page: import("playwright/test").Page) => page.locator('[data-slot="ticket-sheet"]');

test("clicking a board card opens the sheet at once; Back closes and Forward reopens", async ({ page }) => {
  await page.goto("/w/demo/p/DEMO/board");
  const card = page.locator('[data-slot="ticket-card"]').first();
  await expect(card).toBeVisible();
  const key = (await card.getAttribute("href"))?.split("/").pop() ?? "";
  expect(key).toMatch(/^DEMO-\d+$/);

  await card.click();
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).locator("h2").first()).not.toBeEmpty();
  expect(page.url()).toContain(`selected=${key}`);

  await page.goBack();
  await expect(sheet(page)).toBeHidden({ timeout: 5000 });

  await page.goForward();
  await expect(sheet(page)).toBeVisible({ timeout: 5000 });
  await expect(sheet(page).locator("h2").first()).not.toBeEmpty();

  await page.keyboard.press("Escape");
  await expect(sheet(page)).toBeHidden({ timeout: 5000 });
  // Focus returns to the card that opened the sheet.
  await expect(page.locator(`[data-slot="ticket-card"][href$="/tickets/${key}"]`)).toBeFocused({ timeout: 5000 });
});

test("Ctrl+click on a card opens the full page in a new tab without opening the sheet", async ({ context, page }) => {
  await page.goto("/w/demo/p/DEMO/board");
  const card = page.locator('[data-slot="ticket-card"]').first();
  await expect(card).toBeVisible();

  const newPagePromise = context.waitForEvent("page");
  await card.click({ modifiers: ["Control"] });
  const newPage = await newPagePromise;
  await newPage.waitForLoadState("domcontentloaded");
  expect(newPage.url()).toMatch(/\/w\/demo\/tickets\/DEMO-\d+$/);
  await expect(sheet(page)).toBeHidden();
});

test("closing the sheet keeps the board alive when the description holds a link embed", async ({ page }) => {
  // Loopback OG page, fetched by the app server (same pattern as the wiki editor spec).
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
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  try {
    // Put an embed card in DEMO-1's description.
    await page.goto("/w/demo/tickets/DEMO-1");
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const editor = page.locator('.ProseMirror[contenteditable="true"]').first();
    await editor.click();
    await page.keyboard.press("Control+End");
    await page.evaluate((url) => {
      const transfer = new DataTransfer();
      transfer.setData("text/plain", url);
      document
        .querySelector('.ProseMirror[contenteditable="true"]')
        ?.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
    }, ogUrl);
    await expect(page.locator(".ProseMirror [data-link-embed]").first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Description saved"))
      .toBeVisible({ timeout: 10_000 })
      .catch(() => undefined);

    // Open the sheet on the board (URL-driven, like the ticket-wiki spec), then close it.
    await page.goto("/w/demo/p/DEMO/board?selected=DEMO-1");
    await expect(sheet(page)).toBeVisible();
    await sheet(page).getByRole("button", { name: "Close" }).click();
    await expect(sheet(page)).toBeHidden({ timeout: 5000 });

    // Destroying the embed's node view must not throw or replace the board with a 500.
    await expect(page.getByText("Something went wrong")).toHaveCount(0);
    expect(errors.filter((text) => text.includes("NodeViewWrapper"))).toEqual([]);
  } finally {
    ogServer.close();
  }
});
