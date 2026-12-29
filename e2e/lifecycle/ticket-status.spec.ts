import { expect, type Page, test } from "playwright/test";
import { createTicketWithKeyboard, gotoReady, signIn } from "../helpers";

const TYPES_URL = "/w/demo/settings/types";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

async function choose(page: Page, field: RegExp, option: string): Promise<void> {
  const matcher = new RegExp(`\\b${option}\\b`);
  // Reopen-and-retry: live SSE refreshes can remount the open menu mid-click
  // under load, detaching the item; a fresh open usually settles immediately.
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await page.getByRole("button", { name: field }).first().click();
      const target = page
        .getByRole("menuitemradio", { name: matcher })
        .or(page.getByRole("option", { name: matcher }))
        .first();
      await target.scrollIntoViewIfNeeded();
      await target.click({ timeout: 10_000 });
      return;
    } catch {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      if (attempt === 3) throw new Error(`choose(${field}, ${option}) failed after retries`);
    }
  }
}

/** Select a type in the transitions matrix and click one cell checkbox by aria-label. */
async function toggleCell(page: Page, typeName: string, cellLabel: string): Promise<void> {
  await page.locator("#transition-type").click();
  await page.getByRole("option", { name: typeName, exact: true }).click();
  await page.getByRole("checkbox", { name: cellLabel }).click();
}

async function saveTransitions(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Save transitions" }).click();
  await expect(page.getByText("Transitions saved")).toBeVisible();
}

/** Best-effort cleanup: clearing the edge set restores unrestricted movement for the type. */
async function clearTransitions(page: Page, typeName: string): Promise<void> {
  try {
    await gotoReady(page, TYPES_URL);
    await page.locator("#transition-type").click();
    await page.getByRole("option", { name: typeName, exact: true }).click();
    const cell = page.getByRole("checkbox", { name: "Allow To do to In progress" });
    if ((await cell.getAttribute("aria-checked")) === "true") await cell.click();
    await saveTransitions(page);
  } catch {
    // A unique gated type left configured harms no other spec; cleanup is best-effort.
  }
}

const statusButton = (page: Page) => page.getByRole("button", { name: /^Status:/ }).first();

test("D2: a type with configured edges blocks illegal moves and required-field moves until satisfied", async ({ page }) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  const typeName = `Gated ${stamp}`;
  try {
    // Isolated fresh type: configuring seeded types would break every other spec.
    await gotoReady(page, TYPES_URL);
    await page.locator("#new-type-name").fill(typeName);
    await page.getByRole("button", { name: "Add type" }).click();
    await expect(page.getByText("Ticket type created")).toBeVisible();

    await toggleCell(page, typeName, "Allow To do to In progress");
    await saveTransitions(page);

    const key = await createTicketWithKeyboard(page, `Gated probe ${stamp}`);
    await gotoReady(page, `/w/demo/tickets/${key}`);
    await choose(page, /^Type:/, typeName);
    await expect(page.getByRole("button", { name: /^Type:/ }).first()).toContainText(typeName);

    // Illegal edge To do -> Done is refused with the service's exact message.
    await choose(page, /^Status:/, "Done");
    await expect(page.getByText(/is not an allowed transition for/)).toBeVisible();
    await expect.poll(async () => (await statusButton(page).textContent()) ?? "").toContain("To do");

    // The one legal edge works.
    await choose(page, /^Status:/, "In progress");
    await expect(statusButton(page)).toContainText("In progress");

    // Require an assignee on To do -> In progress, then prove the gate.
    await gotoReady(page, TYPES_URL);
    await page.locator("#transition-type").click();
    await page.getByRole("option", { name: typeName, exact: true }).click();
    const edgeRow = page.locator("div", { hasText: "To do → In progress" }).last();
    await edgeRow.getByRole("checkbox", { name: "assignee", exact: true }).click();
    await saveTransitions(page);

    const key2 = await createTicketWithKeyboard(page, `Gated required ${stamp}`);
    await gotoReady(page, `/w/demo/tickets/${key2}`);
    await choose(page, /^Type:/, typeName);
    await choose(page, /^Status:/, "In progress");
    await expect(page.getByText(/This transition requires a value for/)).toBeVisible();
    await expect.poll(async () => (await statusButton(page).textContent()) ?? "").toContain("To do");

    // Assign (E2 picker pattern), then the same move succeeds.
    await page
      .getByRole("button", { name: /^Assignee:/ })
      .locator("visible=true")
      .first()
      .click();
    const menu = page.getByRole("menu", { name: "Assignee" });
    await menu.waitFor();
    const search = menu.getByLabel("Search Assignee");
    if ((await search.count()) > 0) await search.fill("Demo Member");
    const memberOption = menu.getByRole("menuitemradio", { name: /Demo Member/ });
    await memberOption.waitFor();
    await memberOption.scrollIntoViewIfNeeded();
    await memberOption.click();
    await choose(page, /^Status:/, "In progress");
    await expect(statusButton(page)).toContainText("In progress");
  } finally {
    await clearTransitions(page, typeName);
  }
});
