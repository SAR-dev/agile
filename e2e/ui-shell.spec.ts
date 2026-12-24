import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

const PAGE_URL = "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071";

async function cursorOf(locator: import("playwright/test").Locator): Promise<string> {
  return locator.evaluate((el) => getComputedStyle(el).cursor);
}

test("cursors: action buttons point, text fields show the text cursor, disabled resend does not", async ({ page }) => {
  await gotoReady(page, "/login");
  const email = page.getByLabel("Email");
  await expect(email).toBeVisible();
  expect(await cursorOf(email)).toBe("text");

  const submit = page.getByRole("button", { name: "Continue" });
  expect(await cursorOf(submit)).toBe("pointer");

  await email.fill("owner@example.test");
  await submit.click();
  await expect(page).toHaveURL(/\/login\/code/);
  const resend = page.getByRole("button", { name: /Resend/ });
  await expect(resend).toBeDisabled();
  expect(await cursorOf(resend)).toBe("not-allowed");
});

test("workspace top bar and dialogs: create/search actions point, select triggers point, inputs show text", async ({
  context,
  page,
  baseURL,
}) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
  await gotoReady(page, "/w/demo/projects");

  const create = page.getByRole("button", { name: /Create/ }).first();
  expect(await cursorOf(create)).toBe("pointer");
  await page.getByRole("button", { name: "Create project" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await cursorOf(dialog.getByLabel("Name"))).toBe("text");
  const lead = dialog.getByRole("combobox", { name: "Lead" });
  expect(await cursorOf(lead)).toBe("pointer");
  await lead.click();
  const option = page.getByRole("option").first();
  await expect(option).toBeVisible();
  expect(await cursorOf(option)).toBe("pointer");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("signed-out account page has no workspace search/create actions and shows no error toast", async ({ page }) => {
  await gotoReady(page, "/account/security");
  await expect(page.getByRole("button", { name: /Create/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Search or jump/ })).toHaveCount(0);
  await page.keyboard.press("Control+k");
  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Invalid input")).toHaveCount(0);
});

test("phone viewport: wiki editor publish action stays on screen without horizontal overflow", async ({ context, page, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoReady(page, `${PAGE_URL}/edit`);

  const publish = page.getByRole("button", { name: "Publish" }).first();
  await expect(publish).toBeVisible();
  const box = await publish.boundingBox();
  if (!box) throw new Error("Publish button has no bounding box");
  expect(box.x + box.width).toBeLessThanOrEqual(391);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("workspace shortcuts navigate, and typing in fields does not trigger them", async ({ context, page, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
  await gotoReady(page, "/w/demo/projects");

  // `/` and `c` outside a text field open the palette / create dialog.
  await page.keyboard.press("/");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.keyboard.press("c");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  // While typing in a field, the same keys are just text.
  const search = page.getByLabel("Search query");
  await gotoReady(page, "/w/demo/search");
  await search.click();
  await page.keyboard.type("c/g");
  await expect(search).toHaveValue("c/g");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await search.evaluate((el) => el.blur());

  // G-chords navigate between sections of the current project. Start from
  // DEMO explicitly: from a neutral page the shortcut resolves the first
  // project alphabetically, which is not stable once other specs add projects.
  await gotoReady(page, "/w/demo/p/DEMO/tickets");
  await page.keyboard.press("g");
  await page.keyboard.press("b");
  await expect(page).toHaveURL(/\/w\/demo\/p\/DEMO\/board$/);
  await page.keyboard.press("g");
  await page.keyboard.press("i");
  await expect(page).toHaveURL(/\/w\/demo\/p\/DEMO\/tickets$/);
  await page.keyboard.press("g");
  await page.keyboard.press("w");
  await expect(page).toHaveURL(/\/w\/demo\/wiki$/);
});

test("phone viewport: create and publish a wiki page end to end", async ({ context, page, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
  await page.setViewportSize({ width: 390, height: 844 });
  const title = `Phone page ${Date.now()}`;

  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill(title);
  await dialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await gotoReady(page, page.url());

  await page.getByLabel("Page title").fill(title);
  await page.locator(".ProseMirror").click();
  await page.keyboard.type("Phone intro");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/pan");
  await expect(page.getByRole("option", { name: "Panel" })).toBeVisible();
  await page.keyboard.press("Enter");
  await page.locator('[data-panel="info"] p').first().click();
  await page.keyboard.type("Phone panel text");

  const publish = page.getByRole("button", { name: "Publish" }).first();
  const box = await publish.boundingBox();
  if (!box) throw new Error("Publish button has no bounding box");
  expect(box.x + box.width).toBeLessThanOrEqual(391);
  await publish.click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });
  await expect(page.locator('.wiki-prose [data-panel="info"]')).toContainText("Phone panel text");
});
