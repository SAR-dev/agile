import { expect, test } from "playwright/test";
import { createTicketWithKeyboard, gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** Open the command palette with Ctrl/Cmd+K and return its search input. */
async function openPalette(page: import("playwright/test").Page) {
  await gotoReady(page, "/w/demo/p/DEMO/board");
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const input = dialog.getByRole("combobox", { name: "Search or jump to" });
  await expect(input).toBeVisible();
  return input;
}

test("palette finds an ticket by Japanese title substring and Enter opens it", async ({ page }) => {
  const stamp = Date.now();
  const title = `日本語タスク${stamp}`;
  const key = await createTicketWithKeyboard(page, title);

  const input = await openPalette(page);
  await input.fill("日本語タスク");

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(key, { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByText(title)).toBeVisible();

  await page.keyboard.press("Enter");
  await page.waitForURL(`**/w/demo/tickets/${key}`);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
});

test("palette filters actions and projects and shows no-results for nonsense", async ({ page }) => {
  const input = await openPalette(page);
  const dialog = page.getByRole("dialog");

  // Client-side action filtering: only matching actions stay.
  await input.fill("Go to wiki");
  await expect(dialog.getByText("Go to wiki")).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByText("Go to board")).toBeHidden();

  // Project matching by name through the server search.
  await input.fill("Demo");
  await expect(dialog.getByText("Demo Project")).toBeVisible({ timeout: 10_000 });

  // Nothing matches: the empty state names the query.
  await input.fill("zzzqqq");
  await expect(dialog.getByText(/No results for/)).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByText("Demo Project")).toBeHidden();
});
