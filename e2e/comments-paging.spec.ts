import { Client } from "pg";
import { expect, test } from "playwright/test";
import { TEST_DATABASE_URL } from "./db-guard";
import { gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** Seed roots (and one threaded root) on DEMO-2 directly; returns cleanup SQL ids. */
async function seedThreads(marker: string): Promise<{ ticketId: string; cleanupIds: string[]; threadedId: string; firstReplyId: string }> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    const ticket = await client.query<{ id: string }>(
      "SELECT i.id FROM tickets i JOIN projects p ON p.id = i.project_id WHERE p.key = 'DEMO' AND i.number = 2",
    );
    const author = await client.query<{ id: string }>("SELECT id FROM users WHERE email = 'owner@example.test'");
    const ticketId = ticket.rows[0]?.id ?? "";
    const authorId = author.rows[0]?.id ?? "";
    const cleanupIds: string[] = [];
    const base = Date.now();
    let threadedId = "";
    let firstReplyId = "";
    for (let i = 0; i < 25; i += 1) {
      const inserted = await client.query<{ id: string }>(
        "INSERT INTO comments (ticket_id, author_id, body_text, body_json, created_at) VALUES ($1,$2,$3,'{}'::jsonb,$4) RETURNING id",
        [ticketId, authorId, `${marker} root ${i}`, new Date(base + i * 1000)],
      );
      if (inserted.rows[0]) {
        cleanupIds.push(inserted.rows[0].id);
        if (i === 24) threadedId = inserted.rows[0].id;
      }
    }
    for (let i = 0; i < 4; i += 1) {
      const inserted = await client.query<{ id: string }>(
        "INSERT INTO comments (ticket_id, author_id, parent_comment_id, body_text, body_json, created_at) VALUES ($1,$2,$3,$4,'{}'::jsonb,$5) RETURNING id",
        [ticketId, authorId, threadedId, `${marker} reply ${i}`, new Date(base + (100 + i) * 1000)],
      );
      if (inserted.rows[0]) {
        cleanupIds.push(inserted.rows[0].id);
        if (i === 0) firstReplyId = inserted.rows[0].id;
      }
    }
    return { ticketId, cleanupIds, threadedId, firstReplyId };
  } finally {
    await client.end();
  }
}

async function cleanupThreads(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query("DELETE FROM comments WHERE id = ANY($1::uuid[])", [ids]);
  } finally {
    await client.end();
  }
}

test("older comments load on demand and long threads collapse replies", async ({ page }) => {
  const marker = `paging-${Date.now()}`;
  const { cleanupIds } = await seedThreads(marker);
  try {
    await gotoReady(page, "/w/demo/tickets/DEMO-2");
    await expect(page.getByText(`${marker} root 24`)).toBeVisible();
    await expect(page.getByText(`${marker} root 0`)).toBeHidden();

    // Replies start collapsed to the latest two.
    await expect(page.getByText(`${marker} reply 3`)).toBeVisible();
    await expect(page.getByText(`${marker} reply 0`)).toBeHidden();
    await page.getByRole("button", { name: /View all 4 replies/ }).click();
    await expect(page.getByText(`${marker} reply 0`)).toBeVisible();

    await page.getByRole("button", { name: "Show older comments" }).click();
    await expect(page.getByText(`${marker} root 0`)).toBeVisible();
  } finally {
    await cleanupThreads(cleanupIds);
  }
});

test("a permalink reveals an older reply in a long thread", async ({ page }) => {
  const marker = `deep-${Date.now()}`;
  const { cleanupIds, firstReplyId } = await seedThreads(marker);
  try {
    await page.goto(`/w/demo/tickets/DEMO-2?comment=${firstReplyId}#comment-${firstReplyId}`);
    const target = page.locator(`#comment-${firstReplyId}`);
    await expect(target).toBeVisible();
    // The highlight is an attribute-driven CSS animation now, not a ring class.
    await expect(target).toHaveAttribute("data-highlighted", "true");
    await expect(page.getByText(`${marker} root 24`)).toBeVisible();
  } finally {
    await cleanupThreads(cleanupIds);
  }
});

test("a posted comment appears at the top without a reload", async ({ page }) => {
  // gotoReady bounds the idle wait: the ticket page holds an SSE stream open.
  await gotoReady(page, "/w/demo/tickets/DEMO-2");
  const body = `paging-posted-${Date.now()}`;
  await page.getByLabel("Write a comment").fill(body);
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(page.getByText(body)).toBeVisible();
});
