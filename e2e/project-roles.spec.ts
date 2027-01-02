import { expect, test } from "playwright/test";
import { TEST_DATABASE_URL } from "./db-guard";
import { newProjectKey, signIn, signInAs } from "./helpers";

/** Parks a second listed lead directly in the DB (see access-requests.spec.ts). */
async function addDbSecondLead(key: string): Promise<void> {
  const { Client } = await import("pg");
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    const ws = await client.query<{ id: string }>("SELECT id FROM workspaces WHERE slug = 'demo'");
    const workspaceId = ws.rows[0]?.id;
    if (!workspaceId) throw new Error("demo workspace missing");
    const inserted = await client.query<{ id: string }>(
      "INSERT INTO users (email, name) VALUES ('access-lead@example.test', 'Zzz Access Lead') ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id",
    );
    const userId = inserted.rows[0]?.id;
    if (!userId) throw new Error("lead user missing");
    await client.query(
      "INSERT INTO memberships (workspace_id, user_id, role, joined_at) VALUES ($1, $2, 'member', NOW()) ON CONFLICT DO NOTHING",
      [workspaceId, userId],
    );
    await client.query(
      "INSERT INTO project_members (project_id, user_id, role) SELECT id, $2, 'lead' FROM projects WHERE key = $1 AND workspace_id = $3 ON CONFLICT DO NOTHING",
      [key, userId, workspaceId],
    );
  } finally {
    await client.end();
  }
}

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("D17: restricting a project to listed viewers hides it from unlisted members", async ({ page, context, baseURL }) => {
  const stamp = Date.now();
  const key = newProjectKey("R");

  // Create a scratch project as the owner.
  await page.goto("/w/demo/projects");
  await page.getByRole("button", { name: "Create project" }).click();
  const dialog = page.getByRole("dialog", { name: "Create project" });
  await dialog.getByLabel("Name").fill(`R${stamp.toString(36).slice(-8)}`);
  await dialog.getByLabel("Key").fill(key);
  await dialog.locator("#project-lead").click();
  await page.getByRole("option", { name: "Demo Member", exact: true }).click();
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Project created")).toBeVisible();

  // Restrict it explicitly: flip the switch (Demo Member is a listed lead),
  // park a spare lead, then list only Demo Member, as a viewer.
  await page.goto(`/w/demo/p/${key}/settings?tab=members`);
  await page.waitForLoadState("networkidle");
  await page.locator("#project-restricted").click();
  await expect(page.getByText("Project is now restricted")).toBeVisible();
  await addDbSecondLead(key);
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
  await expect(page.getByText(`R${stamp.toString(36).slice(-8)}`)).toHaveCount(0);
});

test("starring a project persists across reload (projects list)", async ({ page }) => {
  const stamp = Date.now();
  const key = newProjectKey("S");
  const name = `S${stamp.toString(36).slice(-8)}`;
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
