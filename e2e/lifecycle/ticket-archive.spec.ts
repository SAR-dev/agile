import { Client } from "pg";
import { expect, type Page, test } from "playwright/test";
import { TEST_DATABASE_URL } from "../db-guard";
import { gotoReady, signIn } from "../helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

async function withDb<T>(work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** A throwaway DEMO ticket, numbered far above the seeded ones. */
async function seedTicket(number: number, type: "epic" | "task" | "subtask", parentId: string | null = null): Promise<string> {
  return withDb(async (client) => {
    const result = await client.query<{ id: string }>(
      `INSERT INTO tickets (project_id, number, type_id, parent_id, title, status_id, reporter_id, rank)
       SELECT i.project_id, $1::int, t.id, $3::uuid, 'e2e ' || $2 || ' ' || $1::int, i.status_id, i.reporter_id, 'zz' || $1::int || 'V'
       FROM tickets i
       JOIN projects p ON p.id = i.project_id
       JOIN ticket_types t ON t.workspace_id = p.workspace_id AND t.key = $2
       WHERE p.key = 'DEMO' AND i.number = 3
       RETURNING id`,
      [number, type, parentId],
    );
    const id = result.rows[0]?.id;
    if (!id) throw new Error("DEMO-3 is missing: seed the base profile first");
    return id;
  });
}

/** Children first: parent_id has no cascade. */
async function cleanup(ids: string[]): Promise<void> {
  await withDb(async (client) => {
    for (const id of [...ids].reverse()) await client.query("DELETE FROM tickets WHERE id = $1", [id]);
  });
}

async function confirmArchive(page: Page, number: number): Promise<void> {
  await gotoReady(page, `/w/demo/tickets/DEMO-${number}`);
  await page.getByRole("button", { name: "More ticket actions" }).click();
  await page.getByRole("menuitem", { name: "Archive ticket" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("1 child ticket");
  await dialog.getByRole("button", { name: /archive/i }).click();
}

const parentOf = (id: string) =>
  withDb(async (client) => (await client.query("SELECT parent_id, deleted_at FROM tickets WHERE id = $1", [id])).rows[0]);

test("archiving an epic detaches its tickets", async ({ page }) => {
  const number = 900_000 + Math.floor(Math.random() * 40_000);
  const epic = await seedTicket(number, "epic");
  const story = await seedTicket(number + 1, "task", epic);
  try {
    await confirmArchive(page, number);
    await expect(page.getByText("Ticket archived")).toBeVisible();
    expect(await parentOf(story)).toEqual({ parent_id: null, deleted_at: null });
  } finally {
    await cleanup([epic, story]);
  }
});

test("a ticket with a subtask cannot be archived", async ({ page }) => {
  const number = 950_000 + Math.floor(Math.random() * 40_000);
  const task = await seedTicket(number, "task");
  const subtask = await seedTicket(number + 1, "subtask", task);
  try {
    await confirmArchive(page, number);
    await expect(page.getByText("This ticket has 1 subtask. Archive or move them first.")).toBeVisible();
    expect((await parentOf(task)).deleted_at).toBeNull();
  } finally {
    await cleanup([task, subtask]);
  }
});
