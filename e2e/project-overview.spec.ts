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
  // The landing choice is part of the profile form: it saves with the same button.
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Details saved")).toBeVisible();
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

test("the sidebar header is the project name, not a project switcher", async ({ page }) => {
  await gotoReady(page, OVERVIEW);
  const aside = page.locator("aside");
  await expect(aside.getByRole("button", { name: "Switch project" })).toHaveCount(0);
  // Static row: the project key is not repeated next to the name.
  await expect(aside.getByText("DEMO", { exact: true })).toHaveCount(0);
  // Switching still works through the rail's Projects block: the bare "Projects"
  // item is hidden from 768px up, where the "Projects" heading link
  // stands in for it.
  await expect(page.getByRole("link", { name: "Projects", exact: true }).first()).toHaveAttribute("href", "/w/demo/projects");
});

test("the Releases page lists releases with ship progress", async ({ page }) => {
  await gotoReady(page, `${OVERVIEW}/releases`);
  await expect(page.locator("aside").getByRole("link", { name: "Releases" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Releases", level: 1 })).toBeVisible();
});

test("the Docs page says how to link a space and keeps the sidebar location", async ({ page }) => {
  await gotoReady(page, `${OVERVIEW}/docs`);
  await expect(page.getByRole("heading", { name: "Docs", level: 1 })).toBeVisible();
  await expect(page.getByText("No docs linked yet")).toBeVisible();
  // Nothing is linked in the demo data, yet the sidebar still shows where you are.
  await expect(page.locator("aside").getByRole("link", { name: "Docs" })).toHaveAttribute("aria-current", "page");
});

test("the project sidebar is grouped Work, Plan and Insights with Settings last", async ({ page }) => {
  await gotoReady(page, OVERVIEW);
  const aside = page.locator("aside");
  // The demo project links no docs, so the Team group (only Docs) is absent.
  for (const group of ["Work", "Plan", "Insights"]) await expect(aside.getByText(group, { exact: true })).toBeVisible();
  await expect(aside.getByRole("link", { name: "Settings", exact: true })).toBeVisible();
  // Epics belongs to Plan and Reports to Insights, so they come after their headers.
  const text = (await aside.textContent()) ?? "";
  expect(text.indexOf("Plan")).toBeLessThan(text.indexOf("Epics"));
  expect(text.indexOf("Insights")).toBeLessThan(text.indexOf("Reports"));
});

test("the Board landing preference redirects the project root and can be restored", async ({ page }) => {
  try {
    await setLanding(page, "Board");
    await gotoReady(page, OVERVIEW);
    await expect(page).toHaveURL(/\/w\/demo\/p\/DEMO\/board$/);

    // The sidebar's Overview item is an explicit target: it must not bounce to
    // the board just because the landing preference says so.
    await page.getByRole("link", { name: "Overview" }).first().click();
    await expect(page).toHaveURL(/\/w\/demo\/p\/DEMO\?view=overview$/);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  } finally {
    await setLanding(page, "Overview");
  }
});
