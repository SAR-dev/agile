import { expect, type Page, test } from "playwright/test";
import { createTicketWithKeyboard, gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** Reopen-and-retry status choice (same pattern as lifecycle/ticket-status.spec.ts). */
async function chooseStatusDone(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await page
        .getByRole("button", { name: /^Status:/ })
        .first()
        .click();
      const target = page
        .getByRole("menuitemradio", { name: /\bDone\b/ })
        .or(page.getByRole("option", { name: /\bDone\b/ }))
        .first();
      await target.scrollIntoViewIfNeeded();
      await target.click({ timeout: 10_000 });
      return;
    } catch {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      if (attempt === 3) throw new Error("choosing Done failed after retries");
    }
  }
}

const statusButton = (page: Page) => page.getByRole("button", { name: /^Status:/ }).first();

test("enforced blocking: Done is refused behind open blockers; a lead can hand-confirm, Cancel cannot", async ({ page }) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  const blockerTitle = `Blocking probe ${stamp}`;
  const blockerKey = await createTicketWithKeyboard(page, blockerTitle);
  const key = await createTicketWithKeyboard(page, `Blocked probe ${stamp}`);
  try {
    await gotoReady(page, `/w/demo/tickets/${key}`);
    // Link: this ticket is blocked by the probe blocker.
    await page.getByRole("button", { name: "Linked tickets" }).click();
    // The form lives behind the section's own add button now.
    await page.getByRole("button", { name: "Link ticket" }).first().click();
    const form = page.locator('[data-slot="link-ticket-form"]');
    await form.getByLabel("Search tickets").fill(blockerTitle);
    await form.getByLabel("Relation").click();
    await page.getByRole("option", { name: "is blocked by", exact: true }).click();
    const target = form.getByRole("option").filter({ hasText: blockerTitle }).first();
    await target.waitFor();
    await target.click();
    await form.getByRole("button", { name: "Link ticket" }).click();
    await expect(page.getByText("Tickets linked")).toBeVisible();

    // Moving to Done opens the blocked dialog instead of moving; Cancel keeps To do.
    await chooseStatusDone(page);
    const blocked = page.locator('[data-slot="blocked-transition-dialog"]');
    await expect(blocked).toBeVisible();
    await expect(blocked).toContainText(blockerTitle);
    await blocked.getByRole("button", { name: "Cancel" }).click();
    await expect(blocked).toBeHidden();
    await expect.poll(async () => (await statusButton(page).textContent()) ?? "").toContain("To do");

    // Re-attempting and hand-confirming moves it, as the workspace owner/lead.
    await chooseStatusDone(page);
    await expect(blocked).toBeVisible();
    await blocked.getByRole("button", { name: "Move anyway" }).click();
    await expect(page.getByText("Status updated")).toBeVisible();
    await expect(statusButton(page)).toContainText("Done");
  } finally {
    // Best-effort: unlink so the probe tickets stay inert for other specs.
    try {
      await gotoReady(page, `/w/demo/tickets/${key}`);
      await page
        .locator('[data-slot="linked-tickets"]')
        .getByRole("button", { name: new RegExp(`^Remove link to ${blockerKey.replace("-", "\\-")}$`) })
        .click();
    } catch {
      // Cleanup is best-effort; the timestamped probe tickets are harmless.
    }
  }
});
