import { expect, test } from "playwright/test";
import { gotoReady, signIn, signInAs } from "./helpers";

const WELCOME_PAGE = "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("page reactions toggle with counts, views show in the meta line, and Print opens the print view", async ({ page }) => {
  await gotoReady(page, WELCOME_PAGE);

  const react = page.getByRole("button", { name: "React with 👍" });
  await expect(react).toBeVisible();
  const before = Number.parseInt(((await react.textContent()) ?? "").replace(/\D/g, "") || "0", 10);
  await react.click();
  await expect(react).toHaveAttribute("aria-pressed", "true");
  await expect(react).toContainText(String(before + 1));
  await react.click();
  await expect(react).toHaveAttribute("aria-pressed", "false");

  await expect(page.getByText(/\d+ views?/)).toBeVisible();

  const popupPromise = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Print page" }).click();
  const popup = await popupPromise;
  await popup.waitForURL(/\/print$/);
  await expect(popup.locator(".print-article")).toBeVisible();
  await expect(popup.locator(".print-article")).toContainText("Welcome");
});

test("restricting a page hides it from members without a grant until re-inherited", async ({ browser, baseURL, page }) => {
  const url = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const createDialog = page.getByRole("dialog", { name: "Create a page" });
  await createDialog.getByLabel("Name").fill(`Restricted ${stamp}`);
  await createDialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  const viewUrl = page.url().replace(/\/edit$/, "");
  await gotoReady(page, viewUrl);

  const openRestrict = async () => {
    await page.getByRole("button", { name: "More page actions" }).click();
    await page.getByRole("menuitem", { name: "Restrict access" }).click();
    return page.getByRole("dialog", { name: "Restrict access" });
  };

  // Restrict to the demo member only (view).
  const dialog = await openRestrict();
  await dialog.getByLabel("Inherit space access").click();
  await dialog.getByLabel("Access for Demo Member").click();
  await page.getByRole("option", { name: "Can view" }).click();
  await dialog.getByRole("button", { name: "Save restrictions" }).click();
  await expect(dialog).toBeHidden();

  const memberContext = await browser.newContext({ baseURL: url });
  const viewerContext = await browser.newContext({ baseURL: url });
  try {
    await signInAs(memberContext, url, "member@example.test");
    const memberPage = await memberContext.newPage();
    await gotoReady(memberPage, viewUrl);
    await expect(memberPage.getByRole("heading", { name: `Restricted ${stamp}` })).toBeVisible();

    await signInAs(viewerContext, url, "viewer@example.test");
    const viewerPage = await viewerContext.newPage();
    await gotoReady(viewerPage, viewUrl);
    await expect(viewerPage.getByRole("heading", { name: "Page not found" })).toBeVisible();
  } finally {
    await memberContext.close();
    await viewerContext.close();
  }

  // Re-inheriting makes the page visible to everyone in the space again.
  const again = await openRestrict();
  await again.getByLabel("Inherit space access").click();
  await again.getByRole("button", { name: "Save restrictions" }).click();
  await expect(again).toBeHidden();
});
