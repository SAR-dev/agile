import { type BrowserContext, expect, type Page, test } from "playwright/test";
import { TEST_DATABASE_URL } from "./db-guard";
import { gotoReady, newProjectKey, signIn, signInAs } from "./helpers";

const VIEWER = "viewer@example.test";
const MEMBER = "member@example.test";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

async function createProject(page: Page, name: string, key: string, preset?: string): Promise<void> {
  await gotoReady(page, "/w/demo/projects");
  await page.getByRole("button", { name: "Create project" }).click();
  const dialog = page.getByRole("dialog", { name: "Create project" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Key").fill(key);
  if (preset) {
    await dialog.locator("#project-role-preset").click();
    await page.getByRole("option", { name: preset }).click();
  }
  // Pin the lead explicitly: the dialog default is the alphabetically first
  // workspace member, which accumulated e2e users can pre-empt.
  await dialog.locator("#project-lead").click();
  await page.getByRole("option", { name: "Demo Member", exact: true }).click();
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Project created")).toBeVisible();
}

/**
 * Parks a second listed lead directly in the DB.
 *
 * Restriction is explicit now (the switch, not the mere presence of rows), and
 * the last listed lead cannot be demoted while restricted — so the flow below
 * needs a spare lead who never signs in.
 */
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

/** Restrict a scratch project to Demo Member (viewer) only, via settings. */
async function restrictToMember(page: Page, key: string): Promise<void> {
  await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
  // Demo Member was created as the primary lead (with a lead row), so the
  // explicit restricted switch can go on; then park a spare lead and demote
  // Demo Member to Viewer (the last-lead guard needs the spare).
  await page.locator("#project-restricted").click();
  await expect(page.getByText("Project is now restricted")).toBeVisible();
  await addDbSecondLead(key);
  const memberSelect = page.getByLabel("Project members: Demo Member");
  await memberSelect.click();
  await page.getByRole("option", { name: "Viewer" }).click();
  await expect(page.getByText("Project member updated")).toBeVisible();
}

async function persona(browser: import("playwright/test").Browser, baseURL: string, email: string): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL });
  await signInAs(context, baseURL, email);
  return context;
}

async function submitRequest(page: Page, message: string): Promise<void> {
  await page.getByRole("button", { name: "Request access" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Message for the leads (optional)").fill(message);
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByText("Access requested")).toBeVisible();
  await expect(page.getByText("Request pending")).toBeVisible();
  await expect(page.getByText("Your request was sent to a project lead.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Request access" })).toHaveCount(0);
}

test("E10: an unlisted member requests access, a lead approves in settings, and the board opens", async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000);
  const url = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  const key = newProjectKey("A");
  const name = `A${stamp.toString(36).slice(-8)}`;
  await createProject(page, name, key);
  await restrictToMember(page, key);

  const requester = await persona(browser, url, VIEWER);
  try {
    const page2 = await requester.newPage();
    await gotoReady(page2, `/w/demo/p/${key}/board`);
    await expect(page2.getByText(/is restricted/)).toBeVisible();
    await submitRequest(page2, `I own the billing epic ${stamp}`);

    await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
    await expect(page.getByRole("heading", { name: "Access requests" })).toBeVisible();
    const row = page.locator("div", { hasText: `I own the billing epic ${stamp}` }).last();
    await expect(row).toContainText("Demo Viewer");
    await row.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByText("Access approved")).toBeVisible();
    await expect(row).toContainText("Approved");

    await gotoReady(page2, `/w/demo/p/${key}/board`);
    await expect(page2.locator('[data-slot="board-column"]').first()).toBeVisible();
    await gotoReady(page2, "/w/demo/projects");
    // The rail lists open projects as well, so scope to the page's own list.
    await expect(page2.locator("#main").getByText(name)).toBeVisible();

    // The decision lands in the role-change audit.
    await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
    await expect(page.getByText("Recent role changes")).toBeVisible();
    await expect(page.locator("li", { hasText: "Demo Viewer" }).first()).toContainText(/Not listed → Member/);
  } finally {
    await requester.close();
  }
});

test("E10: denying a request reopens the gate for a fresh request; listed non-leads see no inbox", async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000);
  const url = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  const key = newProjectKey("D");
  await createProject(page, `D${stamp.toString(36).slice(-8)}`, key);
  await restrictToMember(page, key);

  const requester = await persona(browser, url, VIEWER);
  const member = await persona(browser, url, MEMBER);
  try {
    const page2 = await requester.newPage();
    await gotoReady(page2, `/w/demo/p/${key}/board`);
    await submitRequest(page2, `first ask ${stamp}`);

    // A non-lead cannot open project settings at all: no inbox, no decision buttons.
    const memberPage = await member.newPage();
    await gotoReady(memberPage, `/w/demo/p/${key}/settings?tab=members`);
    await expect(memberPage.getByRole("heading", { name: "Access requests" })).toHaveCount(0);
    await expect(memberPage.getByRole("button", { name: "Approve" })).toHaveCount(0);

    await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
    const row = page.locator("div", { hasText: `first ask ${stamp}` }).last();
    await row.getByRole("button", { name: "Deny" }).click();
    await expect(page.getByText("Access declined")).toBeVisible();
    await expect(row).toContainText("Declined");

    // Pending cleared: the gate offers a fresh request again, without leaking the decision.
    await gotoReady(page2, `/w/demo/p/${key}/board`);
    await expect(page2.getByRole("button", { name: "Request access" })).toBeVisible();
    await expect(page2.getByText("Declined")).toHaveCount(0);
    await submitRequest(page2, `second ask ${stamp}`);

    await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
    await expect(page.getByText("Access requests")).toBeVisible();
    await expect(page.getByText(`second ask ${stamp}`)).toBeVisible();
    await expect(page.getByText(`first ask ${stamp}`)).toBeVisible();
  } finally {
    await requester.close();
    await member.close();
  }
});

test("E4: presets in settings rewrite member rows (Stakeholders → Core team → Open)", async ({ page }) => {
  test.setTimeout(150_000);
  const stamp = Date.now();
  const key = newProjectKey("S");
  await createProject(page, `P${stamp.toString(36).slice(-8)}`, key);

  await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
  const roleSelect = (person: string) => page.getByLabel(`Project members: ${person}`);
  // Creation lists the primary lead, so Demo Member already reads Lead.
  await expect(roleSelect("Demo Member")).toContainText("Lead");

  const presetApplied = /Preset applied \(\d+ changes?\)/;
  const applyPreset = async (label: string, toast: RegExp) => {
    await page.getByLabel("Role preset").click();
    await page.getByRole("option", { name: label }).click();
    await page.getByRole("button", { name: "Apply preset" }).click();
    await expect(page.getByText(toast)).toBeVisible();
  };

  await applyPreset("Stakeholders", presetApplied);
  await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
  await expect(roleSelect("Demo Member")).toContainText("Lead");
  await expect(roleSelect("Demo Viewer")).toContainText("Viewer");

  await applyPreset("Core team", presetApplied);
  await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
  await expect(roleSelect("Demo Member")).toContainText("Lead");
  await expect(roleSelect("Demo Viewer")).toContainText("Not listed");

  await applyPreset("Open", presetApplied);
  await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
  await expect(roleSelect("Demo Member")).toContainText("Not listed");
  await expect(roleSelect("Demo Viewer")).toContainText("Not listed");
});

test("E9: bulk add reports applied, unknown, duplicate and invalid rows without inviting anyone", async ({ page }) => {
  const stamp = Date.now();
  const key = newProjectKey("B");
  await createProject(page, `B${stamp.toString(36).slice(-8)}`, key);

  await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
  await page.locator("#bulk-member-emails").fill("viewer@example.test, ghost@nowhere.example.test, viewer@example.test, not-an-email");
  await page.getByLabel("Role", { exact: true }).click();
  await page.getByRole("option", { name: "Member" }).click();
  await page.getByRole("button", { name: "Add members" }).click();

  const results = page.locator('[data-slot="per-item-results"]');
  await expect(results).toContainText("viewer@example.test");
  await expect(results).toContainText("Role applied");
  await expect(results).toContainText("Not a workspace member — not invited");
  await expect(results).toContainText("Duplicate in this batch");
  await expect(results).toContainText("Not a valid email address");

  await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
  await expect(page.getByLabel("Project members: Demo Viewer")).toContainText("Member");
});

test("E4: creating a project with the Core team preset restricts it immediately", async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000);
  const url = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  const key = newProjectKey("C");
  await createProject(page, `C${stamp.toString(36).slice(-8)}`, key, "Core team");

  await gotoReady(page, `/w/demo/p/${key}/settings?tab=members`);
  await expect(page.getByLabel("Project members: Demo Member")).toContainText("Lead");
  await expect(page.getByLabel("Project members: Demo Viewer")).toContainText("Not listed");
  await expect(page.getByText("Primary lead", { exact: true })).toBeVisible();

  const viewer = await persona(browser, url, VIEWER);
  try {
    const page2 = await viewer.newPage();
    await gotoReady(page2, `/w/demo/p/${key}/board`);
    await expect(page2.getByText(/is restricted/)).toBeVisible();
  } finally {
    await viewer.close();
  }
});
