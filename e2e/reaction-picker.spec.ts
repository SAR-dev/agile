import { Client } from "pg";
import { expect, test } from "playwright/test";
import { TEST_DATABASE_URL } from "./db-guard";
import { gotoReady, signIn, signInAs } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("comment reaction picker opens horizontally on a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // The seeded comments live on DEMO-2.
  // gotoReady bounds the idle wait: the issue page holds an SSE stream open.
  await gotoReady(page, "/w/demo/issues/DEMO-2");

  const trigger = page.getByRole("button", { name: "React to comment" }).first();
  await expect(trigger).toBeVisible();
  await trigger.click();

  const first = page.getByRole("button", { name: "React with 👍" });
  const second = page.getByRole("button", { name: "React with 🎉" });
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  const a = await first.boundingBox();
  const b = await second.boundingBox();
  expect(a).not.toBeNull();
  expect(b).not.toBeNull();
  // Same row: the picker is a horizontal wrapping row, not a vertical menu.
  expect(Math.abs((a?.y ?? 0) - (b?.y ?? 0))).toBeLessThan(8);
  expect(b?.x ?? 0).toBeGreaterThan(a?.x ?? 0);
});

test("system admin configures the project's reaction emojis in settings", async ({ context, page }) => {
  // A dedicated system admin who is also a demo-workspace owner (the settings
  // page itself still requires membership; the editor additionally requires
  // the system role).
  const email = "reaction-admin@example.test";
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      "INSERT INTO users (email, name, system_role) VALUES ($1, 'Reaction Admin', 'admin') ON CONFLICT (email) DO UPDATE SET system_role = 'admin'",
      [email],
    );
    await client.query(
      `INSERT INTO memberships (workspace_id, user_id, role, joined_at)
       SELECT w.id, u.id, 'owner', now() FROM workspaces w JOIN users u ON u.email = $1 WHERE w.slug = 'demo'
       ON CONFLICT (workspace_id, user_id) DO NOTHING`,
      [email],
    );
  } finally {
    await client.end();
  }

  await signInAs(context, "http://localhost:4000", email);
  await page.goto("/w/demo/p/DEMO/settings");
  const section = page.locator("section", { hasText: "Comment reaction emojis" });
  await expect(section).toBeVisible();

  await section.getByRole("button", { name: "React with 🔥" }).click();
  await section.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Reaction emojis saved")).toBeVisible();
});
