import { expect, type Page, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** Create a scratch project with Demo Member as the (pointer-only) primary lead. */
async function createOpenProject(page: Page, name: string, key: string): Promise<void> {
  await gotoReady(page, "/w/demo/projects");
  await page.getByRole("button", { name: "Create project" }).click();
  const dialog = page.getByRole("dialog", { name: "Create project" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Key").fill(key);
  await dialog.locator("#project-lead").click();
  await page.getByRole("option", { name: "Demo Member" }).click();
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Project created")).toBeVisible();
}

const roleSelect = (page: Page, person: string) => page.getByLabel(`Project members: ${person}`);

async function setRole(page: Page, person: string, role: string): Promise<void> {
  await roleSelect(page, person).click();
  await page.getByRole("option", { name: role, exact: true }).click();
}

test("E1/E2/E3: primary lead grants the lead role only on restricted projects, the last lead is guarded, changes are audited", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const stamp = Date.now();
  const key = `L${stamp.toString().slice(-9)}`;
  await createOpenProject(page, `Lead project ${stamp}`, key);

  await gotoReady(page, `/w/demo/p/${key}/settings`);
  // Open project: the primary lead is a pointer only — no member row yet.
  await expect(roleSelect(page, "Demo Member")).toContainText("Not listed");
  await expect(page.getByText("Primary lead", { exact: true })).toBeVisible();

  // Listing anyone restricts the project; saving the general tab then grants
  // the primary lead the lead role (E1) and records it in the audit (E3).
  await setRole(page, "Demo Viewer", "Member");
  await expect(page.getByText("Project member updated")).toBeVisible();
  await page.getByLabel("Project lead").click();
  await page.getByRole("option", { name: "Demo Member" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Project settings saved")).toBeVisible();
  await expect(roleSelect(page, "Demo Member")).toContainText("Lead");
  const audit = page.locator("li", { hasText: "Demo Member" }).first();
  await expect(audit).toContainText("Not listed → Lead");
  await expect(audit).toContainText("Demo Owner");

  // E2: demoting the only lead while other rows remain is refused and changes nothing.
  await setRole(page, "Demo Member", "Member");
  await expect(page.getByText(/restricted project needs at least one lead/i)).toBeVisible();
  await gotoReady(page, `/w/demo/p/${key}/settings`);
  await expect(roleSelect(page, "Demo Member")).toContainText("Lead");

  // With a second lead in place the demotion succeeds and clears the pointer.
  await setRole(page, "Demo Viewer", "Lead");
  await expect(page.getByText("Project member updated").first()).toBeVisible();
  await setRole(page, "Demo Member", "Member");
  await expect(page.getByText("Project member updated").first()).toBeVisible();
  await expect(roleSelect(page, "Demo Member")).toContainText("Member");
  await expect(page.getByText("Primary lead", { exact: true })).toHaveCount(0);
  await expect(page.locator("li", { hasText: "Demo Member" }).first()).toContainText("Lead → Member");
});
