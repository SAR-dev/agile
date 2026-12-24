import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("to-do: add from the rail, edit, finish, reopen and delete", async ({ page }) => {
  test.setTimeout(120_000);
  const text = `Call the printer ${Date.now()}`;

  await gotoReady(page, "/w/demo");
  await page.getByRole("navigation", { name: "Areas" }).getByRole("link", { name: "To-do" }).click();
  await expect(page).toHaveURL(/\/w\/demo\/todos$/);

  await page.getByRole("textbox", { name: "New to-do" }).fill(text);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const open = page.getByRole("list", { name: "Open to-dos" });
  await expect(open.getByText(text)).toBeVisible();

  // The row actions are shown on hover (or focus), so hover the row first.
  const act = async (label: string, name: string) => {
    await page.locator("li", { hasText: label }).first().hover();
    await page.getByRole("button", { name }).first().click();
  };

  await act(text, `Edit: ${text}`);
  await page.getByRole("textbox", { name: "Edit to-do" }).fill(`${text} today`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(open.getByText(`${text} today`)).toBeVisible();

  await act(`${text} today`, `Mark as done: ${text} today`);
  await expect(page.getByText(`${text} today`)).toBeHidden();
  await page.getByRole("button", { name: /^Done/ }).click();
  await act(`${text} today`, `Reopen: ${text} today`);
  await expect(open.getByText(`${text} today`)).toBeVisible();

  // It survives a reload, then goes for good.
  await page.reload();
  await act(`${text} today`, `Delete: ${text} today`);
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(`${text} today`)).toBeHidden();
});

test("to-do: the page fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoReady(page, "/w/demo/todos");
  await page.getByRole("textbox", { name: "New to-do" }).fill("a".repeat(200));
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("list", { name: "Open to-dos" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("to-do: add from an ticket and open it from the toast", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoReady(page, "/w/demo/tickets/DEMO-1");
  await page.getByRole("button", { name: "More ticket actions" }).click();
  await page.getByRole("menuitem", { name: "Add to to-do" }).click();
  // The message depends on whether an earlier run left an open item.
  await expect(page.getByText(/Added to your to-do list|Already in your to-do list/)).toBeVisible();
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page).toHaveURL(/\/w\/demo\/todos\?edit=/);
  await expect(page.getByRole("textbox", { name: "Edit to-do" })).toContainText("DEMO-1");
});
