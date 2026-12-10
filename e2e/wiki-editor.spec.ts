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

  // The page tree starts collapsed; the toggle expands and hides it.
  const treeLabel = page.locator("main").getByText("Pages", { exact: true });
  await expect(page.getByRole("button", { name: "Show page tree" })).toBeVisible();
  await expect(treeLabel).toHaveCount(0);
  await page.getByRole("button", { name: "Show page tree" }).click();
  await expect(treeLabel).toBeVisible();
  await page.getByRole("button", { name: "Hide page tree" }).click();
  await expect(treeLabel).toHaveCount(0);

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
