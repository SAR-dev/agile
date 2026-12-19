import { expect, test } from "playwright/test";
import { gotoReady, signIn, signInAs } from "./helpers";

const WELCOME_PAGE = "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("a label can be added, browsed from its chip and removed", async ({ page }) => {
  const label = `e2e-label-${Date.now()}`;
  await gotoReady(page, WELCOME_PAGE);

  await page.getByRole("button", { name: "Add label" }).click();
  const input = page.getByLabel("New label");
  // Escape closes the input without adding anything.
  await input.press("Escape");
  await expect(page.getByLabel("New label")).toHaveCount(0);
  await page.getByRole("button", { name: "Add label" }).click();
  await input.fill(label);
  await input.press("Enter");
  const chip = page.getByRole("link", { name: label, exact: true });
  await expect(chip).toBeVisible();

  // The chip opens the space's label browse view, listing this page.
  await chip.click();
  await expect(page).toHaveURL(new RegExp(`/w/demo/wiki/DOCS/labels\\?label=${label}`));
  await expect(page.getByRole("heading", { name: `Pages labeled “${label}”` })).toBeVisible();
  await expect(page.getByRole("link", { name: /Welcome/ }).first()).toBeVisible();

  // Back on the page, remove it again.
  await gotoReady(page, WELCOME_PAGE);
  await page.getByRole("button", { name: `Remove label ${label}` }).click();
  await expect(page.getByRole("link", { name: label, exact: true })).toHaveCount(0);
});

test("a viewer without edit access sees labels but cannot change them", async ({ browser, baseURL, page }) => {
  const url = baseURL ?? "http://localhost:4000";
  const title = `Label viewer ${Date.now()}`;
  await gotoReady(page, "/w/demo/wiki/DOCS");
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill(title);
  await dialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/, { timeout: 15_000 });
  const viewUrl = page.url().replace(/\/edit$/, "");
  await gotoReady(page, viewUrl);

  // Give the demo member view-only access to this page.
  await page.getByRole("button", { name: "More page actions" }).click();
  await page.getByRole("menuitem", { name: "Restrict access" }).click();
  const restrict = page.getByRole("dialog", { name: "Restrict access" });
  await restrict.getByLabel("Inherit space access").click();
  await restrict.getByLabel("Access for Demo Member").click();
  await page.getByRole("option", { name: "Can view" }).click();
  await restrict.getByRole("button", { name: "Save restrictions" }).click();
  await expect(restrict).toBeHidden();

  const memberContext = await browser.newContext({ baseURL: url });
  try {
    await signInAs(memberContext, url, "member@example.test");
    const memberPage = await memberContext.newPage();
    await gotoReady(memberPage, viewUrl);
    await expect(memberPage.getByRole("heading", { name: title })).toBeVisible();
    await expect(memberPage.getByRole("button", { name: "Add label" })).toHaveCount(0);
  } finally {
    await memberContext.close();
  }
});
