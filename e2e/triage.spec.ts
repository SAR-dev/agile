import { expect, type Page, test } from "playwright/test";
import { createTicketWithKeyboard, gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

const TRIAGE_URL = "/w/demo/p/DEMO/triage";
const triageRow = (page: Page, title: string, key: string) =>
  page.locator("div").filter({ hasText: title }).filter({ hasText: key }).last();

/** Turn DEMO triage intake on and save; pair with restoreTriage in finally. */
async function enableTriage(page: Page): Promise<void> {
  await gotoReady(page, "/w/demo/p/DEMO/settings?tab=workflow");
  const toggle = page.locator("#project-triage-enabled");
  if (!(await toggle.isChecked())) await toggle.click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Project settings saved")).toBeVisible();
  // The project sidebar only shows Triage while the project enables it.
  await gotoReady(page, "/w/demo/p/DEMO/board");
  await expect(page.locator("aside").getByRole("link", { name: /Triage/ })).toBeVisible();
}

async function restoreTriage(page: Page): Promise<void> {
  try {
    await gotoReady(page, "/w/demo/p/DEMO/settings?tab=workflow");
    const toggle = page.locator("#project-triage-enabled");
    if (await toggle.isChecked()) {
      await toggle.click();
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByText("Project settings saved")).toBeVisible();
    }
    await gotoReady(page, "/w/demo/p/DEMO/board");
    await expect(page.locator("aside").getByRole("link", { name: /Triage/ })).toHaveCount(0);
  } catch {
    // Best-effort restore: the toggle state is read back on the next run's setup.
  }
}

async function mintWriteToken(page: Page, name: string): Promise<string> {
  await gotoReady(page, "/w/demo/settings/tokens");
  await page.locator("#new-token-name").fill(name);
  await page.locator("#new-token-write").click();
  await page.getByRole("button", { name: "Create token" }).click();
  await expect(page.getByText("Copy this token now")).toBeVisible();
  const plain = await page.getByLabel(/Copy this token now/).inputValue();
  await page.getByRole("button", { name: "Done" }).click();
  return plain;
}

async function revokeToken(page: Page, name: string): Promise<void> {
  try {
    await gotoReady(page, "/w/demo/settings/tokens");
    const row = page.locator("div").filter({ hasText: name }).last();
    await row.getByRole("button", { name: "Revoke" }).click();
    await expect(page.getByText("Token revoked")).toBeVisible();
  } catch {
    // Token cleanup is best-effort; a leaked named token does not affect other specs.
  }
}

/** Create an ticket through the API (the only path that lands in triage). */
async function intake(page: Page, token: string, title: string): Promise<string> {
  const res = await page.request.post("/api/v1/workspaces/demo/projects/DEMO/tickets", {
    headers: { Authorization: `Bearer ${token}` },
    data: { title, priority: "high" },
  });
  expect(res.status()).toBe(201);
  const body = (await res.json()) as { key: string };
  expect(body.key).toMatch(/^DEMO-\d+$/);
  return body.key;
}

test("B1: API intake queues for triage; accept boards it, decline trashes it, merge folds it into a target", async ({ page }) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  const tokenName = `e2e-triage-${stamp}`;
  let token = "";
  try {
    const targetTitle = `Merge target ${stamp}`;
    const targetKey = await createTicketWithKeyboard(page, targetTitle);
    await enableTriage(page);
    token = await mintWriteToken(page, tokenName);

    // Accept: queued first, then the board shows the card.
    const acceptTitle = `Triage accept ${stamp}`;
    const acceptKey = await intake(page, token, acceptTitle);
    await gotoReady(page, TRIAGE_URL);
    await expect(triageRow(page, acceptTitle, acceptKey)).toBeVisible();
    await triageRow(page, acceptTitle, acceptKey).getByRole("button", { name: "Accept" }).click();
    await expect(page.getByText("Accepted")).toBeVisible();
    await gotoReady(page, "/w/demo/p/DEMO/board");
    await expect(
      page
        .locator('[data-slot="board-column"]')
        .filter({ hasText: "To do" })
        .locator('[data-slot="ticket-card"]')
        .filter({ hasText: acceptTitle }),
    ).toBeVisible();

    // Decline: archived to Trash, never on the board.
    const declineTitle = `Triage decline ${stamp}`;
    const declineKey = await intake(page, token, declineTitle);
    await gotoReady(page, TRIAGE_URL);
    await triageRow(page, declineTitle, declineKey).getByRole("button", { name: "Decline" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Decline" }).click();
    await expect(page.getByText("Declined")).toBeVisible();
    await gotoReady(page, "/w/demo/p/DEMO/tickets?deleted=1");
    await expect(page.getByText(declineTitle)).toBeVisible();

    // Merge as duplicate of the UI-created target.
    const mergeTitle = `Triage merge ${stamp}`;
    const mergeKey = await intake(page, token, mergeTitle);
    await gotoReady(page, TRIAGE_URL);
    await triageRow(page, mergeTitle, mergeKey).getByRole("button", { name: "Merge as duplicate" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Search for the existing ticket").fill(targetTitle);
    const candidate = dialog.getByRole("button").filter({ hasText: targetTitle });
    await expect(candidate.first()).toBeVisible();
    await candidate.first().click();
    await expect(page.getByText("Merged as duplicate")).toBeVisible();
    await gotoReady(page, TRIAGE_URL);
    await expect(page.getByText(mergeTitle)).toHaveCount(0);
    void targetKey;
  } finally {
    if (token) await revokeToken(page, tokenName);
    await restoreTriage(page);
  }
});

test("B1: snoozing parks a queued ticket and counts it under the queue", async ({ page }) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  const tokenName = `e2e-triage-snooze-${stamp}`;
  let token = "";
  try {
    await enableTriage(page);
    token = await mintWriteToken(page, tokenName);
    const title = `Triage snooze ${stamp}`;
    const key = await intake(page, token, title);

    await gotoReady(page, TRIAGE_URL);
    await expect(triageRow(page, title, key)).toBeVisible();
    await page.locator(`[data-triage-snooze="${key}"] button`).click();
    await page.getByRole("button", { name: "Tomorrow" }).click();
    await expect(page.getByText("Snoozed", { exact: true })).toBeVisible();
    await expect(page.getByText(/snoozed/)).toBeVisible();
    await expect(page.getByText(title)).toHaveCount(0);
  } finally {
    if (token) await revokeToken(page, tokenName);
    await restoreTriage(page);
  }
});
