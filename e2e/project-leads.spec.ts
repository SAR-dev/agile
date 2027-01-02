import { expect, type Page, test } from "playwright/test";
import { gotoReady, newProjectKey, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** Create a scratch project with Demo Member as the primary lead. */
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
  const key = newProjectKey("L");
  await createOpenProject(page, `L${stamp.toString(36).slice(-8)}`, key);

  await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
  // Creation lists the primary lead, so the select already shows Lead.
  await expect(roleSelect(page, "Demo Member")).toContainText("Lead");
  await expect(page.getByText("Primary lead", { exact: true })).toBeVisible();

  // Restriction is explicit now: flip the switch (a listed lead exists).
  await page.locator("#project-restricted").click();
  await expect(page.getByText("Project is now restricted")).toBeVisible();

  // E2: demoting the only listed lead is refused and changes nothing.
  await setRole(page, "Demo Member", "Member");
  await expect(page.getByText(/restricted project needs at least one lead/i)).toBeVisible();
  await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
  await expect(roleSelect(page, "Demo Member")).toContainText("Lead");

  // E1: naming Demo Viewer the primary lead on a restricted project grants
  // them the lead role and records it in the audit (E3).
  await gotoReady(page, `/w/demo/p/${key}/settings`);
  await page.getByLabel("Project lead").click();
  await page.getByRole("option", { name: "Demo Viewer" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Project settings saved")).toBeVisible();
  await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
  await expect(roleSelect(page, "Demo Viewer")).toContainText("Lead");
  const audit = page.locator("li", { hasText: "Demo Viewer" }).first();
  await expect(audit).toContainText("Not listed → Lead");
  await expect(audit).toContainText("Demo Owner");

  // With a second lead in place the demotion succeeds; the pointer stays with Demo Viewer.
  await setRole(page, "Demo Member", "Member");
  await expect(page.getByText("Project member updated").first()).toBeVisible();
  await expect(roleSelect(page, "Demo Member")).toContainText("Member");
  await expect(page.getByText("Primary lead", { exact: true })).toBeVisible();
  await expect(page.locator("li", { hasText: "Demo Member" }).first()).toContainText("Lead → Member");
});
