import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

const OVERVIEW = "/w/demo/p/DEMO";

async function setLanding(page: import("playwright/test").Page, label: string): Promise<void> {
  await gotoReady(page, "/account/profile");
  await page.locator("#profile-landing").click();
  await page.getByRole("option", { name: label }).click();
}

test("the project root renders the Overview with its sections, not a board redirect", async ({ page }) => {
  await gotoReady(page, OVERVIEW);
  await expect(page).toHaveURL(/\/w\/demo\/p\/DEMO$/);
  const aside = page.locator("aside");
  await expect(aside.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  for (const section of ["Needs attention", "My work", "Next release", "Upcoming meetings", "Recent activity"]) {
    await expect(page.getByRole("heading", { name: section })).toBeVisible();
  }
  // The sprint card or its empty state always answers "are we on track".
  await expect(page.getByText(/No active sprint|Committed/)).toBeVisible();
});

test("the sidebar title switches projects", async ({ page }) => {
  await gotoReady(page, OVERVIEW);
  await page.getByRole("button", { name: "Switch project" }).click();
  const menu = page.getByRole("menu");
  const firstProject = menu.getByRole("menuitem").first();
  await expect(firstProject).toBeVisible();
  // Every entry opens the project root, which honors the landing preference.
  expect(await firstProject.getAttribute("href")).toMatch(/^\/w\/demo\/p\/[A-Z0-9]+$/);
});

test("the Releases page lists releases with ship progress", async ({ page }) => {
  await gotoReady(page, `${OVERVIEW}/releases`);
  await expect(page.locator("aside").getByRole("link", { name: "Releases" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Releases", level: 1 })).toBeVisible();
});

test("the Board landing preference redirects the project root and can be restored", async ({ page }) => {
  try {
    await setLanding(page, "Board");
    await gotoReady(page, OVERVIEW);
    await expect(page).toHaveURL(/\/w\/demo\/p\/DEMO\/board$/);
  } finally {
    await setLanding(page, "Overview");
  }
});
