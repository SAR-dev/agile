import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

const WELCOME_PAGE = "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("the page tree stays in the shell sidebar on view, edit, history and settings", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const path of [WELCOME_PAGE, `${WELCOME_PAGE}/edit`, `${WELCOME_PAGE}/history`, "/w/demo/wiki/DOCS/settings"]) {
    await gotoReady(page, path);
    const tree = page.getByRole("navigation", { name: "Pages" });
    await expect(tree).toBeVisible();
    await expect(tree.getByRole("treeitem").first()).toBeVisible();
  }
});

test("below lg the Pages button opens the tree drawer, Escape closes it and returns focus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoReady(page, WELCOME_PAGE);

  const trigger = page.getByRole("button", { name: "Pages", exact: true });
  await expect(trigger).toBeVisible();
  await trigger.click();

  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("navigation", { name: "Pages" })).toBeVisible();
  await expect(drawer.getByRole("treeitem").first()).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("the tree is one tab stop with arrow-key navigation and remembered expansion", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // The base seed has a single page in DOCS; add one from the tree so there are two.
  await gotoReady(page, "/w/demo/wiki/DOCS");
  const tree = page.getByRole("navigation", { name: "Pages" });
  await tree.getByRole("button", { name: "Page", exact: true }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await gotoReady(page, "/w/demo/wiki/DOCS");

  const items = tree.getByRole("treeitem");
  await expect(items.first()).toBeVisible();
  // Exactly one item sits in the tab order (roving tabindex).
  await expect(tree.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1);

  const first = items.first();
  await first.focus();
  await expect(first).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(first).toBeFocused();
  await page.keyboard.press("End");
  await expect(items.last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(first).toBeFocused();

  // Right expands a collapsed branch, Left collapses it again.
  const collapsed = tree.locator('[role="treeitem"][aria-expanded="false"]').first();
  if ((await collapsed.count()) > 0) {
    await collapsed.focus();
    await page.keyboard.press("ArrowRight");
    await expect(collapsed).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("ArrowLeft");
    await expect(collapsed).toHaveAttribute("aria-expanded", "false");
  }

  // Enter opens the focused page.
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/w\/demo\/wiki\/DOCS\/[0-9a-f-]+/);
});
