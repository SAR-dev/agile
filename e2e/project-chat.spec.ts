import { Client } from "pg";
import { expect, test } from "playwright/test";
import { TEST_DATABASE_URL } from "./db-guard";
import { clearRateLimits, configureAiSettings, resetAiSettings } from "./fixtures";
import { gotoReady, signIn, signInAs } from "./helpers";

const SECOND_PROJECT_KEY = "CHAT2";

async function withDb<T>(work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

async function createProject(key: string, restricted = false): Promise<string> {
  return withDb(async (client) => {
    const project = await client.query<{ id: string }>(
      `INSERT INTO projects (workspace_id, key, name, restricted)
       SELECT id, $1, 'Chat e2e project', $2 FROM workspaces WHERE slug = 'demo'
       ON CONFLICT (workspace_id, key) DO UPDATE SET restricted = EXCLUDED.restricted
       RETURNING id`,
      [key, restricted],
    );
    const id = project.rows[0]?.id;
    if (!id) throw new Error(`Could not create project ${key}`);
    return id;
  });
}

async function deleteProject(key: string): Promise<void> {
  await withDb(async (client) => {
    await client.query("DELETE FROM projects WHERE key = $1 AND workspace_id = (SELECT id FROM workspaces WHERE slug = 'demo')", [key]);
  });
}

test.beforeEach(async ({ context, baseURL }) => {
  await clearRateLimits("ai:");
  await resetAiSettings();
  await configureAiSettings("demo", { enabled: true });
  await signIn(context, baseURL ?? "http://localhost:4000");
  await deleteProject(SECOND_PROJECT_KEY);
  // The panel opens the most recent saved chat, so each test starts with none.
  await withDb((client) => client.query("DELETE FROM ai_chats"));
});

test.afterEach(async () => {
  await deleteProject(SECOND_PROJECT_KEY);
  await resetAiSettings();
});

function openPanel(page: import("playwright/test").Page) {
  return page.getByRole("button", { name: "Ask AI" });
}

test("streams an answer in the top bar panel, links to the full page, and deletes the chat", async ({ page }) => {
  await gotoReady(page, "/w/demo/p/DEMO/board");
  await openPanel(page).click();

  const sheet = page.getByRole("complementary", { name: "Project chat" });
  await expect(sheet.getByText("Project chat")).toBeVisible();
  // A real ticket key from the seeded DEMO project appears in the suggestions.
  await expect(sheet.getByRole("button", { name: /^Summarize DEMO-\d+\.$/ })).toBeVisible();

  await sheet.getByPlaceholder("Ask about this project…").fill("What is blocked this sprint?");
  await sheet.getByRole("button", { name: "Send" }).click();

  await expect(sheet.getByText("Mock draft for: What is blocked this sprint?")).toBeVisible();
  await sheet.getByRole("button", { name: "More options" }).click();
  // The menu is rendered outside the sheet.
  await expect(page.getByRole("menuitem", { name: "Open full page" })).toBeVisible();
  await page.keyboard.press("Escape");

  await sheet.getByRole("button", { name: "Delete chat", exact: true }).click();
  await sheet.getByRole("button", { name: "Delete" }).click();
  await expect(sheet.getByText("Mock draft for: What is blocked this sprint?")).toHaveCount(0);
});

test("keeps past chats on the server: new chat, reopen, reload, delete", async ({ page }) => {
  await gotoReady(page, "/w/demo/p/DEMO/board");
  await openPanel(page).click();
  const sheet = page.getByRole("complementary", { name: "Project chat" });
  const box = sheet.getByPlaceholder("Ask about this project…");
  const firstAnswer = sheet.getByText("Mock draft for: First question");
  const secondAnswer = sheet.getByText("Mock draft for: Second question");

  await box.fill("First question");
  await sheet.getByRole("button", { name: "Send" }).click();
  await expect(firstAnswer).toBeVisible();

  await sheet.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: "New chat" }).click();
  await expect(firstAnswer).toHaveCount(0);
  await box.fill("Second question");
  await sheet.getByRole("button", { name: "Send" }).click();
  await expect(secondAnswer).toBeVisible();

  await sheet.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: "History" }).click();
  await sheet.getByRole("button", { name: /^First question/ }).click();
  await expect(firstAnswer).toBeVisible();
  await expect(secondAnswer).toHaveCount(0);
  await box.fill("A follow-up");
  await sheet.getByRole("button", { name: "Send" }).click();
  await expect(sheet.getByText("Mock draft for: A follow-up")).toBeVisible();

  // After a reload the chat with the newest message comes back.
  await page.reload();
  await openPanel(page).click();
  await expect(sheet.getByText("Mock draft for: A follow-up")).toBeVisible();
  await expect(firstAnswer).toBeVisible();

  await sheet.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: "History" }).click();
  await sheet.getByRole("button", { name: "Options for chat: First question" }).click();
  // The menu is rendered outside the sheet.
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await sheet.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(sheet.getByRole("button", { name: /^First question/ })).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: /^Second question/ })).toBeVisible();
});

test("saves a stopped reply once", async ({ page }) => {
  await gotoReady(page, "/w/demo/p/DEMO/board");
  await openPanel(page).click();
  const sheet = page.getByRole("complementary", { name: "Project chat" });
  // The mock AI holds this reply open after its first words.
  await sheet.getByPlaceholder("Ask about this project…").fill("[slow] Stop me");
  await sheet.getByRole("button", { name: "Send" }).click();
  await expect(sheet.getByText(/Mock/)).toBeVisible();
  await sheet.getByRole("button", { name: "Stop" }).click();

  const replies = () =>
    withDb(async (client) => {
      const rows = await client.query<{ finish_reason: string }>("SELECT finish_reason FROM ai_chat_messages WHERE role = 'assistant'");
      return rows.rows.map((row) => row.finish_reason);
    });
  await expect.poll(replies).toEqual(["aborted"]);
});

test("Stop cancels a pending reply", async ({ page }) => {
  await gotoReady(page, "/w/demo/p/DEMO/board");
  await openPanel(page).click();
  const sheet = page.getByRole("complementary", { name: "Project chat" });

  const deferred: { release?: () => void } = {};
  const wait = new Promise<void>((resolve) => {
    deferred.release = resolve;
  });
  await page.route("**/api/projects/chat", async (route) => {
    await wait;
    await route.continue().catch(() => undefined);
  });

  await sheet.getByPlaceholder("Ask about this project…").fill("Delayed question");
  await sheet.getByRole("button", { name: "Send" }).click();
  const stop = sheet.getByRole("button", { name: "Stop" });
  await expect(stop).toBeVisible();
  await stop.click();
  await expect(stop).toHaveCount(0);
  deferred.release?.();
  await page.unroute("**/api/projects/chat");
});

test("marks a partial reply incomplete and retries a failed request", async ({ page }) => {
  await gotoReady(page, "/w/demo/p/DEMO/board");
  await openPanel(page).click();
  const sheet = page.getByRole("complementary", { name: "Project chat" });

  const partialSse = [
    'data: {"type":"start","messageId":"msg-partial"}\n\n',
    'data: {"type":"text-start","id":"text-1"}\n\n',
    'data: {"type":"text-delta","id":"text-1","delta":"Partial answer"}\n\n',
    'data: {"type":"text-end","id":"text-1"}\n\n',
    'data: {"type":"finish-step"}\n\n',
    'data: {"type":"finish"}\n\n',
  ].join("");
  let failOnce = true;
  await page.route("**/api/projects/chat", async (route) => {
    if (failOnce) {
      failOnce = false;
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: { code: "rate_limited", message: "Too many attempts, try again later" } }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      headers: { "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" },
      body: partialSse,
    });
  });

  await sheet.getByPlaceholder("Ask about this project…").fill("A question");
  await sheet.getByRole("button", { name: "Send" }).click();
  await expect(sheet.getByRole("alert")).toContainText("Too many attempts, try again later");
  await sheet.getByRole("button", { name: "Retry" }).click();
  await expect(sheet.getByText("Partial answer")).toBeVisible();
  await expect(sheet.getByText("This answer may be incomplete.")).toBeVisible();
  await page.unroute("**/api/projects/chat");
});

test("carries history from the panel to the full page and isolates other projects", async ({ page }) => {
  await gotoReady(page, "/w/demo/p/DEMO/board");
  await openPanel(page).click();
  const sheet = page.getByRole("complementary", { name: "Project chat" });
  await sheet.getByPlaceholder("Ask about this project…").fill("Hello from the board");
  await sheet.getByRole("button", { name: "Send" }).click();
  await expect(sheet.getByText("Mock draft for: Hello from the board")).toBeVisible();

  await sheet.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: "Open full page" }).click();
  const full = page.getByRole("region", { name: "Project chat" });
  await expect(full.getByText("Mock draft for: Hello from the board")).toBeVisible();
  await expect(full.getByRole("heading", { name: "History" })).toBeVisible();
  await expect(page).toHaveURL(/\/w\/demo\/p\/DEMO\/board$/);

  // Closing returns to the docked chat that was open underneath.
  await full.getByRole("button", { name: "Close chat" }).click();
  await expect(page.getByRole("complementary", { name: "Project chat" }).getByText("Mock draft for: Hello from the board")).toBeVisible();

  await createProject(SECOND_PROJECT_KEY);
  await gotoReady(page, `/w/demo/p/${SECOND_PROJECT_KEY}/board`);
  await openPanel(page).click();
  await expect(
    page.getByRole("complementary", { name: "Project chat" }).getByText("Ask a question about this project to get started."),
  ).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Project chat" }).getByText("Mock draft for: Hello from the board")).toHaveCount(0);
});

test("offers Ask AI in the top bar of project pages, but not on the full chat page", async ({ page }) => {
  await gotoReady(page, "/w/demo/p/DEMO/backlog");
  await expect(page.getByRole("banner").getByRole("button", { name: "Ask AI" })).toBeVisible();

  await openPanel(page).hover();
  await expect(page.getByRole("tooltip")).toHaveText("Ask AI");
  await expect(openPanel(page).locator("svg")).toHaveCSS("animation-name", "ask-ai-wiggle");
  await expect(page.getByRole("link", { name: "Chat", exact: true })).toHaveCount(0);

  await openPanel(page).click();
  await page.getByRole("complementary", { name: "Project chat" }).getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: "Open full page" }).click();
  await expect(page.getByRole("region", { name: "Project chat" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Project" })).toContainText("DEMO");

  // The old project address moves to the workspace chat.
  await gotoReady(page, "/w/demo/p/DEMO/chat");
  await expect(page).toHaveURL(/\/w\/demo\/chat\?project=DEMO$/);
  await expect(page.getByRole("link", { name: "AI chat" })).toBeVisible();
});

test("attaches a ticket with @ and keeps it for follow-ups", async ({ page }) => {
  await gotoReady(page, "/w/demo/p/DEMO/backlog");
  await openPanel(page).click();
  const panel = page.getByRole("complementary", { name: "Project chat" });
  const box = panel.getByPlaceholder("Ask about this project…");
  await box.pressSequentially("@welcome");
  await expect(panel.getByRole("option", { name: /Write the welcome page/ })).toBeVisible();
  await box.press("Escape");
  await expect(panel).toBeVisible();
  await box.pressSequentially(" ");
  await box.press("Backspace");
  await box.press("Enter");
  await expect(panel.getByRole("button", { name: "Remove DEMO-3" })).toBeVisible();

  await box.fill("Summarize it");
  await box.press("Enter");
  await expect(panel.getByRole("link", { name: "DEMO-3" })).toBeVisible();
  await page.reload();
  await openPanel(page).click();
  await expect(page.getByRole("complementary", { name: "Project chat" }).getByRole("button", { name: "Remove DEMO-3" })).toBeVisible();
});

test("hides the chat when AI is disabled or the project is restricted", async ({ context, page, baseURL }) => {
  await resetAiSettings();
  await gotoReady(page, "/w/demo/p/DEMO/board");
  await expect(openPanel(page)).toHaveCount(0);
  await gotoReady(page, "/w/demo/p/DEMO/chat");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

  // Workspace owners are implicit project leads, so a member is needed to test restriction.
  await configureAiSettings("demo", { enabled: true });
  const privateId = await createProject("CHATPRIV", true);
  await signInAs(context, baseURL ?? "http://localhost:4000", "member@example.test");
  await gotoReady(page, "/w/demo/p/CHATPRIV/chat");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

  const api = await context.request.post(`${baseURL ?? "http://localhost:4000"}/api/projects/chat`, {
    headers: { Origin: baseURL ?? "http://localhost:4000" },
    data: {
      workspaceId: await withDb(
        async (client) => (await client.query<{ id: string }>("SELECT id FROM workspaces WHERE slug = 'demo'")).rows[0]?.id,
      ),
      projectId: privateId,
      chatId: "33333333-3333-4333-8333-333333333333",
      message: { id: "m1", content: "hi" },
    },
  });
  expect(api.status()).toBe(404);
  await deleteProject("CHATPRIV");
});
