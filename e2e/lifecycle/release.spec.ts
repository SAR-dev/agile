import { expect, type Page, test } from "playwright/test";
import { createProject, gotoReady, signIn } from "../helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** A new release in a project of its own, shown on the settings page. */
async function createRelease(page: Page) {
  const key = await createProject(page);
  await gotoReady(page, `/w/demo/p/${key}/settings?tab=releases`);
  await page.locator("#new-release-name").fill("1.0");
  await page.getByRole("button", { name: "Add release" }).click();
  await expect(page.getByText("Release created")).toBeVisible();
  return page.getByRole("combobox", { name: "State", exact: true });
}

async function chooseState(page: Page, state: string) {
  await page.getByRole("combobox", { name: "State", exact: true }).click();
  await page.getByRole("option", { name: state, exact: true }).click();
}

test("LR1: a release moves from planned to active, released and archived", async ({ page }) => {
  const state = await createRelease(page);
  await expect(state).toHaveText("Planned");

  for (const next of ["Active", "Released", "Archived"]) {
    const response = page.waitForResponse((r) => r.request().method() === "POST");
    await chooseState(page, next);
    await response;
    await page.reload();
    await expect(state).toHaveText(next);
  }
});

test("LR2: a release cannot move backwards or skip a state", async ({ page }) => {
  const state = await createRelease(page);

  // Skipping "Active" is refused.
  await chooseState(page, "Released");
  await expect(page.getByText("A planned release cannot become released")).toBeVisible();
  await page.reload();
  await expect(state).toHaveText("Planned");

  const response = page.waitForResponse((r) => r.request().method() === "POST");
  await chooseState(page, "Active");
  await response;

  // Going back is refused.
  await chooseState(page, "Planned");
  await expect(page.getByText("A active release cannot become planned")).toBeVisible();
  await page.reload();
  await expect(state).toHaveText("Active");
});
