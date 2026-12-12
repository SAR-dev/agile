import { expect, test } from "playwright/test";
import { signIn, signInAs } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("D17: restricting a project to listed viewers hides it from unlisted members", async ({ page, context, baseURL }) => {
  const stamp = Date.now();
  const key = `R${stamp.toString().slice(-5)}`;

  // Create a scratch project as the owner.
  await page.goto("/w/demo/projects");
  await page.getByRole("button", { name: "Create project" }).click();
  const dialog = page.getByRole("dialog", { name: "Create project" });
  await dialog.getByLabel("Name").fill(`Restricted ${stamp}`);
  await dialog.getByLabel("Key").fill(key);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Project created")).toBeVisible();

  // Restrict it: list only Demo Member, as a viewer.
  await page.goto(`/w/demo/p/${key}/settings`);
  await page.waitForLoadState("networkidle");
  const memberSelect = page.getByLabel("Project members: Demo Member");
  await memberSelect.click();
  await page.getByRole("option", { name: "Viewer" }).click();
  await expect(page.getByText("Project member updated")).toBeVisible();
  await expect(memberSelect).toContainText("Viewer");

  // The viewer (member@example.test) can open the board…
  await signInAs(context, baseURL ?? "http://localhost:4000", "member@example.test");
  await page.goto(`/w/demo/p/${key}/board`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(key, { exact: true }).first()).toBeVisible();

  // …but an unlisted member (viewer@example.test) gets the E10 access gate
  // (request access) instead of the board, and no listing.
  await signInAs(context, baseURL ?? "http://localhost:4000", "viewer@example.test");
  await page.goto(`/w/demo/p/${key}/board`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/is restricted/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Request access" })).toBeVisible();
  await page.goto("/w/demo/projects");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(`Restricted ${stamp}`)).toHaveCount(0);
});

test("starring a project persists across reload (projects list)", async ({ page }) => {
  const stamp = Date.now();
  const key = `S${stamp.toString().slice(-5)}`;
  const name = `Star me ${stamp}`;
  await page.goto("/w/demo/projects");
  await page.getByRole("button", { name: "Create project" }).click();
  const dialog = page.getByRole("dialog", { name: "Create project" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Key").fill(key);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Project created")).toBeVisible();

  await page.goto("/w/demo/projects");
  await page.waitForLoadState("networkidle");
  const starButton = page.getByRole("button", { name: new RegExp(`Star ${name}`) });
  await expect(starButton).toBeVisible();
  await starButton.click();
  await expect(page.getByRole("button", { name: new RegExp(`Unstar ${name}`) })).toBeVisible();

  // Regression: the list page used to hardcode starred:false, so a reload unstarred everything.
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: new RegExp(`Unstar ${name}`) })).toBeVisible();

  await page.getByRole("button", { name: new RegExp(`Unstar ${name}`) }).click();
  await expect(page.getByRole("button", { name: new RegExp(`Star ${name}`) })).toBeVisible();
});
