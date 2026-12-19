import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("a page can be starred from its header and appears on the wiki home", async ({ page }) => {
  const title = `Starred ${Date.now()}`;
  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill(title);
  await dialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/, { timeout: 15_000 });
  const viewUrl = page.url().replace(/\/edit$/, "");
  await gotoReady(page, viewUrl);

  await page.getByRole("button", { name: "Star page" }).click();
  const unstar = page.getByRole("button", { name: "Unstar page" });
  await expect(unstar).toHaveAttribute("aria-pressed", "true");

  await gotoReady(page, "/w/demo/wiki");
  const starred = page.locator("section", { has: page.getByRole("heading", { name: "Starred" }) });
  await expect(starred.getByRole("button", { name: new RegExp(title) })).toBeVisible();

  // Unstar again so the list stays clean for the next run.
  await gotoReady(page, viewUrl);
  await unstar.click();
  await expect(page.getByRole("button", { name: "Star page" })).toHaveAttribute("aria-pressed", "false");
});
