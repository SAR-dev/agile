import { expect, test } from "playwright/test";
import { addMember, addProjectMember } from "./fixtures";
import { newProjectKey, signIn, signInAs } from "./helpers";

/**
 * The create-ticket dialog is gated by `ticket:create`: workspace owners and
 * listed project members can create, while project viewers cannot even open it.
 */

test("create ticket dialog follows project roles", async ({ page, context, baseURL }) => {
  const base = baseURL ?? "http://localhost:4000";
  const key = newProjectKey("R");
  await signIn(context, base);

  // Create a scratch project as the workspace owner.
  await page.goto("/w/demo/projects");
  await page.getByRole("button", { name: "Create project" }).click();
  const projectDialog = page.getByRole("dialog", { name: "Create project" });
  await projectDialog.getByLabel("Name").fill(`Role dialog ${key}`);
  await projectDialog.getByLabel("Key").fill(key);
  await projectDialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Project created")).toBeVisible();

  // Restrict the project and list a member and a viewer.
  await page.goto(`/w/demo/p/${key}/settings?tab=members`);
  await expect(page.getByRole("switch", { name: "Restricted project" })).toBeVisible();
  const restricted = page.getByRole("switch", { name: "Restricted project" });
  if ((await restricted.getAttribute("aria-checked")) !== "true") await restricted.click();
  await addMember("member@example.test", "Demo Member", "demo", "member");
  await addMember("viewer@example.test", "Demo Viewer", "demo", "member");
  await addProjectMember("member@example.test", key, "member");
  await addProjectMember("viewer@example.test", key, "viewer");

  // Owner sees the dialog and can open it.
  await page.goto(`/w/demo/p/${key}/board`);
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /\+ Create/ })
    .first()
    .click();
  await expect(page.getByRole("dialog", { name: /New ticket in/ })).toBeVisible();

  // Project member also sees and can open the dialog.
  await signInAs(context, base, "member@example.test");
  await page.goto(`/w/demo/p/${key}/board`);
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /\+ Create/ })
    .first()
    .click();
  await expect(page.getByRole("dialog", { name: /New ticket in/ })).toBeVisible();

  // Project viewer has no create control at all.
  await signInAs(context, base, "viewer@example.test");
  await page.goto(`/w/demo/p/${key}/board`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: /\+ Create/ })).toHaveCount(0);
});
