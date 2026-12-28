import { Client } from "pg";
import { expect, type Locator, test } from "playwright/test";
import { SEED_IDS } from "@/db/seed-ids";
import { TEST_DATABASE_URL } from "./db-guard";
import { clearActiveSprints, createTicketWithKeyboard, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

const column = (page: import("playwright/test").Page, name: string) => page.locator('[data-slot="board-column"]').filter({ hasText: name });

const submit = (page: import("playwright/test").Page) => page.getByRole("button", { name: "Submit", exact: true }).click();

async function drag(page: import("playwright/test").Page, handle: Locator, target: Locator): Promise<void> {
  await handle.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  await handle.hover();
  const source = await handle.boundingBox();
  const destination = await target.boundingBox();
  if (!source || !destination) throw new Error("Drag source or target has no bounding box");
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  // dnd-kit's activation constraint needs a small move before the real drag.
  await page.mouse.move(source.x + source.width / 2 + 12, source.y + source.height / 2 + 12, { steps: 3 });
  await page.waitForTimeout(300);
  await page.mouse.move((source.x + destination.x) / 2, destination.y + 80, { steps: 10 });
  await page.waitForTimeout(150);
  await page.mouse.move(destination.x + destination.width / 2, destination.y + 40, { steps: 40 });
  await page.waitForTimeout(500);
  await page.mouse.up();
}

test("F1: board columns render and dragging a card changes and persists its status", async ({ page }) => {
  const title = `DnD ${Date.now()}`;
  await createTicketWithKeyboard(page, title);
  await expect(column(page, "To do")).toBeVisible();
  await expect(column(page, "In progress")).toBeVisible();
  await expect(column(page, "Done")).toBeVisible();

  // Filter by the unique title, not the key: DEMO-10 is a substring of DEMO-100.
  const card = column(page, "To do").locator('[data-slot="sortable-board-card"]').filter({ hasText: title });
  await expect(card).toBeVisible();
  const dropzone = column(page, "In progress").locator('[data-slot="board-column-dropzone"]');
  await drag(page, card.getByRole("button", { name: /^Drag / }), dropzone);
  await expect(page.getByText("1 change", { exact: true })).toBeVisible();
  await submit(page);
  await expect(page.getByText("1 change saved")).toBeVisible({ timeout: 10_000 });

  await page.reload();
  await expect(column(page, "In progress").locator('[data-slot="ticket-card"]').filter({ hasText: title })).toBeVisible();
});

test("dragging by the handle does not swallow the next card click", async ({ page }) => {
  const title = `Handle click ${Date.now()}`;
  await createTicketWithKeyboard(page, title);
  const card = column(page, "To do").locator('[data-slot="sortable-board-card"]').filter({ hasText: title });
  await drag(page, card.getByRole("button", { name: /^Drag / }), column(page, "Done").locator('[data-slot="board-column-dropzone"]'));
  // The drag ended with a click somewhere on the board; the next click on the card itself must open it.
  await page.waitForTimeout(300);
  await page.locator('[data-slot="sortable-board-card"]').filter({ hasText: title }).locator('[data-slot="ticket-card"]').click();
  await expect(page.locator('[data-slot="ticket-sheet"]')).toBeVisible({ timeout: 10_000 });
});

test("F2: backlog drag reorders tickets and survives reload", async ({ page }) => {
  const key = await createTicketWithKeyboard(page, `Backlog DnD ${Date.now()}`);
  await page.goto("/w/demo/p/DEMO/backlog");
  await page.waitForLoadState("networkidle");
  const rows = page.locator('[data-slot="backlog-row"]');
  const before = await rows.allTextContents();
  const indexBefore = before.findIndex((text) => text.includes(key));

  // Drop on a distant row: dropping on the immediate neighbour can resolve to a
  // no-op in dnd-kit's sortable maths, which made this test flaky.
  const handle = page.getByRole("button", { name: `Drag ${key}` });
  await drag(page, handle, rows.last());
  await submit(page);
  await expect(page.getByText("1 change saved")).toBeVisible({ timeout: 10_000 });
  await page.reload();
  await page.waitForLoadState("networkidle");
  const after = await page.locator('[data-slot="backlog-row"]').allTextContents();
  const indexAfter = after.findIndex((text) => text.includes(key));
  expect(indexAfter).not.toBe(indexBefore);
});

test("F4: a project cannot have two active sprints", async ({ page }) => {
  await clearActiveSprints();
  try {
    const first = `First sprint ${Date.now()}`;
    await page.goto("/w/demo/p/DEMO/sprints");
    await page.getByRole("button", { name: "Create sprint" }).click();
    await page.getByLabel("Name").fill(first);
    await page.getByRole("button", { name: "Create sprint" }).click();
    await expect(page.getByText(`${first} planned`)).toBeVisible();
    await page.getByRole("row").filter({ hasText: first }).getByRole("button", { name: "Start" }).click();
    await expect(page.getByText(`${first} started`)).toBeVisible();

    const second = `Second sprint ${Date.now()}`;
    await page.getByRole("button", { name: "Create sprint" }).click();
    await page.getByLabel("Name").fill(second);
    await page.getByRole("button", { name: "Create sprint" }).click();
    await expect(page.getByText(`${second} planned`)).toBeVisible();
    await page.getByRole("row").filter({ hasText: second }).getByRole("button", { name: "Start" }).click();
    await expect(page.getByText(/"[^"]+" is already active\. Complete it first\./)).toBeVisible();

    const client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    try {
      const active = await client.query<{ total: string }>(
        "SELECT count(*)::text AS total FROM sprints WHERE project_id = $1 AND state = 'active'",
        [SEED_IDS.project],
      );
      expect(Number(active.rows[0]?.total)).toBe(1);
    } finally {
      await client.end();
    }
  } finally {
    await clearActiveSprints();
  }
});

test("F5: keyboard drag reorders a card within its column and persists", async ({ page }) => {
  const stamp = Date.now();
  const titleA = `Kb drag A ${stamp}`;
  const titleB = `Kb drag B ${stamp}`;
  await createTicketWithKeyboard(page, titleA);
  await createTicketWithKeyboard(page, titleB);
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");

  const todoCards = column(page, "To do").locator('[data-slot="sortable-board-card"]');
  async function relativeOrder(): Promise<number> {
    const texts = await todoCards.allTextContents();
    const indexA = texts.findIndex((text) => text.includes(titleA));
    const indexB = texts.findIndex((text) => text.includes(titleB));
    expect(indexA).toBeGreaterThanOrEqual(0);
    expect(indexB).toBeGreaterThanOrEqual(0);
    return Math.sign(indexB - indexA);
  }
  const before = await relativeOrder();
  expect(before).not.toBe(0);

  // Lift whichever of the two cards sits lower by one position with the keyboard.
  const texts = await todoCards.allTextContents();
  const lowerTitle = texts.findIndex((text) => text.includes(titleA)) > texts.findIndex((text) => text.includes(titleB)) ? titleA : titleB;
  const grip = column(page, "To do").getByRole("button", { name: `Drag ${lowerTitle}` });
  await grip.focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(350);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(200);
  await page.keyboard.press("Space");
  await submit(page);
  await expect(page.getByText(/changes? saved/)).toBeVisible({ timeout: 10_000 });

  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(column(page, "To do").locator('[data-slot="sortable-board-card"]').filter({ hasText: titleB })).toBeVisible();
  expect(await relativeOrder()).toBe(-before);
});

test("F6: keyboard drag moves a card across columns and persists", async ({ page }) => {
  const title = `Kb cross ${Date.now()}`;
  await createTicketWithKeyboard(page, title);
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");

  const grip = column(page, "To do").getByRole("button", { name: `Drag ${title}` });
  await expect(grip).toBeVisible();
  await grip.focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(350);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(300);
  await page.keyboard.press("Space");

  await submit(page);
  await expect(page.getByText("1 change saved")).toBeVisible({ timeout: 10_000 });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(column(page, "In progress").locator('[data-slot="ticket-card"]').filter({ hasText: title })).toBeVisible();
});

test("F7: keyboard drag reorders a backlog row and persists", async ({ page }) => {
  const key = await createTicketWithKeyboard(page, `Kb backlog ${Date.now()}`);
  await page.goto("/w/demo/p/DEMO/backlog");
  await page.waitForLoadState("networkidle");

  const rows = page.locator('[data-slot="backlog-row"]');
  const before = (await rows.allTextContents()).findIndex((text) => text.includes(key));
  expect(before).toBeGreaterThanOrEqual(0);

  const grip = page.getByRole("button", { name: `Drag ${key}` });
  await grip.scrollIntoViewIfNeeded();
  await grip.focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(350);
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(400);
  await page.keyboard.press("Space");
  await submit(page);
  await expect(page.getByText("1 change saved")).toBeVisible({ timeout: 10_000 });

  await page.reload();
  await page.waitForLoadState("networkidle");
  const after = (await page.locator('[data-slot="backlog-row"]').allTextContents()).findIndex((text) => text.includes(key));
  expect(after).toBe(before + 1);
});

test("F8: an unsubmitted move is not saved, survives filtering and can be discarded", async ({ page }) => {
  const title = `Pending ${Date.now()}`;
  await createTicketWithKeyboard(page, title);
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  const card = (name: string) => column(page, name).locator('[data-slot="sortable-board-card"]').filter({ hasText: title });

  let writes = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) writes += 1;
  });
  await drag(
    page,
    card("To do").getByRole("button", { name: /^Drag / }),
    column(page, "In progress").locator('[data-slot="board-column-dropzone"]'),
  );
  await expect(card("In progress")).toHaveAttribute("data-pending", "true");
  await expect(card("In progress")).toContainText("was To do");
  expect(writes).toBe(0);

  await page.getByRole("textbox", { name: "Filter tickets" }).fill(title);
  await expect(page).toHaveURL(/q=/);
  await expect(card("In progress")).toHaveAttribute("data-pending", "true");

  await page.getByRole("link", { name: "Backlog" }).first().click();
  await expect(page.getByRole("alertdialog")).toContainText("Leave without submitting?");
  await page.getByRole("button", { name: "Stay on board" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page).toHaveURL(/board/);

  await page.getByRole("button", { name: "Discard" }).click();
  await expect(card("To do")).toBeVisible();
  await expect(page.locator('[data-slot="pending-moves-bar"]')).toHaveCount(0);
});

test("F9: a card changed by someone else is flagged, not overwritten", async ({ page }) => {
  const title = `Conflict ${Date.now()}`;
  await createTicketWithKeyboard(page, title);
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  const card = (name: string) => column(page, name).locator('[data-slot="sortable-board-card"]').filter({ hasText: title });
  await drag(
    page,
    card("To do").getByRole("button", { name: /^Drag / }),
    column(page, "In progress").locator('[data-slot="board-column-dropzone"]'),
  );
  await expect(card("In progress")).toHaveAttribute("data-pending", "true");

  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query("UPDATE tickets SET priority = 'high' WHERE title = $1", [title]);
  } finally {
    await client.end();
  }
  await submit(page);
  await expect(card("In progress")).toContainText("changed after you moved it", { timeout: 10_000 });
  await page.getByRole("button", { name: `Undo move of ${title}` }).click();
  await expect(card("To do")).toBeVisible();
});

test("F10: shortcuts and reload warn about unsubmitted moves, and Leave goes on", async ({ page }) => {
  const title = `Leave ${Date.now()}`;
  await createTicketWithKeyboard(page, title);
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await column(page, "To do")
    .getByRole("button", { name: `Drag ${title}` })
    .focus();
  for (const key of ["Space", "ArrowRight", "Space"]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(350);
  }
  await expect(page.locator('[data-slot="pending-moves-bar"]')).toBeVisible();

  const warning = page.waitForEvent("dialog");
  void page.evaluate(() => window.location.reload());
  const prompt = await warning;
  expect(prompt.type()).toBe("beforeunload");
  await prompt.dismiss();

  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("g");
  await page.keyboard.press("i");
  await expect(page.getByRole("alertdialog")).toContainText("Leave without submitting?");
  await page.getByRole("button", { name: "Leave", exact: true }).click();
  await expect(page).toHaveURL(/\/tickets/);
});

test("F11: the dragged card keeps its width and stays under the cursor on a wide screen", async ({ page }) => {
  const title = `Wide ${Date.now()}`;
  await createTicketWithKeyboard(page, title);
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  const card = column(page, "To do").locator('[data-slot="sortable-board-card"]').filter({ hasText: title });
  await card.hover();
  const source = await card.boundingBox();
  const grip = await card.getByRole("button", { name: /^Drag / }).boundingBox();
  if (!source || !grip) throw new Error("Card has no bounding box");
  const x = grip.x + grip.width / 2;
  const y = grip.y + grip.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 100, y + 100, { steps: 10 });
  // The overlay copy is the last card with this title in the document.
  const dragged = page.locator('[data-slot="ticket-card"]').filter({ hasText: title }).last();
  await expect.poll(async () => Math.round((await dragged.boundingBox())?.x ?? 0)).toBe(Math.round(source.x + 100));
  expect(Math.round((await dragged.boundingBox())?.width ?? 0)).toBe(Math.round(source.width));
  await page.keyboard.press("Escape");
  await page.mouse.up();
});
