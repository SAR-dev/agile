import { Client } from "pg";
import { expect, type Page, test } from "playwright/test";
import { SEED_IDS } from "../db/seed-ids";
import { TEST_DATABASE_URL } from "./db-guard";
import { gotoReady, signIn } from "./helpers";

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

type Seeded = { summaryId: string; finishedId: string };

/** Two root comments by the signed-in owner; their replies are removed with them. */
async function seedTicketThreads(marker: string): Promise<Seeded> {
  return withDb(async (client) => {
    const insert = async (body: string) => {
      const result = await client.query<{ id: string }>(
        `INSERT INTO comments (ticket_id, author_id, body_text, body_json)
         SELECT i.id, u.id, $1, '{}'::jsonb FROM tickets i JOIN projects p ON p.id = i.project_id, users u
         WHERE p.key = 'DEMO' AND i.number = 3 AND u.email = 'owner@example.test' RETURNING id`,
        [body],
      );
      const id = result.rows[0]?.id;
      if (!id) throw new Error("DEMO-3 is missing: seed the base profile first");
      return id;
    };
    return { summaryId: await insert(`${marker} decision`), finishedId: await insert(`${marker} question`) };
  });
}

async function seedPageThreads(marker: string, pageId: string): Promise<Seeded> {
  return withDb(async (client) => {
    const insert = async (body: string) => {
      const result = await client.query<{ id: string }>(
        `INSERT INTO page_comments (page_id, author_id, body_text, body_json)
         SELECT $1, id, $2, '{}'::jsonb FROM users WHERE email = 'owner@example.test' RETURNING id`,
        [pageId, body],
      );
      const id = result.rows[0]?.id;
      if (!id) throw new Error("the seeded owner is missing");
      return id;
    };
    return { summaryId: await insert(`${marker} decision`), finishedId: await insert(`${marker} question`) };
  });
}

async function cleanup(table: "comments" | "page_comments", ids: Seeded): Promise<void> {
  await withDb((client) =>
    client.query(`DELETE FROM ${table} WHERE parent_comment_id = ANY($1::uuid[]) OR id = ANY($1::uuid[])`, [
      [ids.summaryId, ids.finishedId],
    ]),
  );
}

async function fromMenu(page: Page, commentId: string, item: string): Promise<void> {
  await page.locator(`#comment-${commentId}`).getByRole("button", { name: "More actions" }).first().click();
  await page.getByRole("menuitem", { name: item }).click();
}

/** Pin one thread, close the other, then reply to the closed one so it comes back. */
async function pinCloseReply(page: Page, ids: Seeded, marker: string): Promise<void> {
  const pinned = page.locator('[data-slot="pinned-comment"]');
  const closedLine = page.getByRole("button", { name: /threads? closed/ });

  await fromMenu(page, ids.summaryId, "Pin as summary");
  await expect(pinned).toContainText(`${marker} decision`);
  await expect(pinned).toContainText("Pinned by");
  await expect(page.getByText(`${marker} decision`)).toHaveCount(1);

  await fromMenu(page, ids.finishedId, "Close thread");
  await expect(page.getByText(`${marker} question`)).toBeHidden();

  await page.reload();
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
  await expect(pinned).toContainText(`${marker} decision`);
  await expect(page.getByText(`${marker} question`)).toBeHidden();

  await closedLine.click();
  const thread = page.locator(`#comment-${ids.finishedId}`);
  await expect(thread).toContainText("Closed by");
  await thread
    .getByRole("button", { name: "Reply to comment" })
    .or(thread.getByRole("button", { name: "Reply" }))
    .first()
    .click();
  // The reply composer sits inside the thread; typing in the page-level one would start a new thread.
  await thread.locator('[contenteditable="true"]').fill(`${marker} one more thing`);
  await thread.getByRole("button", { name: "Reply", exact: true }).last().click();

  await expect(thread.getByText(`${marker} one more thing`)).toBeVisible();
  await expect(thread).not.toContainText("Closed by");
}

test("ticket comments: pin, close, reply to reopen", async ({ page }) => {
  const marker = `threads-${Date.now()}`;
  const ids = await seedTicketThreads(marker);
  try {
    await gotoReady(page, "/w/demo/tickets/DEMO-3");
    await pinCloseReply(page, ids, marker);
  } finally {
    await cleanup("comments", ids);
  }
});

test("wiki comments: pin, close, reply to reopen", async ({ page }) => {
  const marker = `threads-${Date.now()}`;
  const ids = await seedPageThreads(marker, SEED_IDS.page);
  try {
    await gotoReady(page, `/w/demo/wiki/DOCS/${SEED_IDS.page}`);
    await pinCloseReply(page, ids, marker);
  } finally {
    await cleanup("page_comments", ids);
  }
});
