import { Client } from "pg";
import { expect, test } from "playwright/test";
import { TEST_DATABASE_URL } from "./db-guard";
import { gotoReady, LOGIN_EMAIL, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** A workspace with one project and nothing in it, owned by the signed-in test user. */
async function createFreshWorkspace(slug: string): Promise<void> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      "INSERT INTO workspaces (id, slug, name, created_by) SELECT gen_random_uuid(), $1, 'Fresh Workspace', id FROM users WHERE email = $2",
      [slug, LOGIN_EMAIL],
    );
    await client.query(
      "INSERT INTO memberships (workspace_id, user_id, role, joined_at) SELECT w.id, u.id, 'owner', now() FROM workspaces w CROSS JOIN users u WHERE w.slug = $1 AND u.email = $2",
      [slug, LOGIN_EMAIL],
    );
    await client.query(
      "INSERT INTO projects (workspace_id, key, name) SELECT id, 'FRESH', 'Fresh Project' FROM workspaces WHERE slug = $1",
      [slug],
    );
  } finally {
    await client.end();
  }
}

test("a fresh workspace shows empty states across home, board, backlog, tickets and wiki", async ({ page }) => {
  const slug = `fresh-${Date.now()}`;
  await createFreshWorkspace(slug);

  // Home is one view at a time; recently viewed and starred each have their own.
  await gotoReady(page, `/w/${slug}?view=recent`);
  await expect(page.getByText("Nothing viewed yet.")).toBeVisible();
  await gotoReady(page, `/w/${slug}?view=starred`);
  await expect(page.getByText("No starred projects or spaces yet.")).toBeVisible();

  await gotoReady(page, `/w/${slug}/p/FRESH/board`);
  for (const name of ["To do", "In progress", "Done"]) {
    await expect(page.locator('[data-slot="board-column"]').filter({ hasText: name })).toBeVisible();
  }
  await expect(page.locator('[data-slot="ticket-card"]')).toHaveCount(0);

  await gotoReady(page, `/w/${slug}/p/FRESH/backlog`);
  await expect(page.getByText("Backlog is empty. Add an ticket to start planning.")).toBeVisible();

  await gotoReady(page, `/w/${slug}/p/FRESH/tickets`);
  await expect(page.getByText("No tickets match these filters")).toBeVisible();

  await gotoReady(page, `/w/${slug}/wiki`);
  await expect(page.getByText("No spaces yet.")).toBeVisible();
});
