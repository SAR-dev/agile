import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("[[ inserts a page link, publishes with its title, and the target lists the source under Linked from", async ({ page }) => {
  const title = `Link source ${Date.now()}`;
  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill(title);
  await dialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/, { timeout: 15_000 });
  await gotoReady(page, page.url());

  // [[ opens page search; choosing inserts a node that only stores the target id.
  await page.locator(".ProseMirror").click();
  await page.keyboard.type("[[Welcome");
  const option = page.getByRole("option", { name: /Welcome/ }).first();
  await expect(option).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Enter");
  const link = page.locator(".ProseMirror [data-page-link]");
  await expect(link).toContainText("Welcome");

  await page.getByRole("button", { name: "Publish" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });

  // The published HTML resolves the id to a titled, same-site link.
  const published = page.locator(".wiki-prose [data-page-link]");
  await expect(published).toContainText("Welcome");
  await expect(published).toHaveAttribute("href", /^\/w\/demo\/wiki\/DOCS\/[0-9a-f-]{36}$/);

  // The target page lists the source under Linked from (a collapsible section, so no heading role).
  await published.click();
  await expect(page).toHaveURL(/\/w\/demo\/wiki\/DOCS\/[0-9a-f-]{36}$/);
  const linkedFrom = page.locator('[data-slot="collapsible-section"]').filter({ hasText: "Linked from" });
  await expect(linkedFrom.getByRole("link", { name: new RegExp(title) })).toBeVisible();
});
