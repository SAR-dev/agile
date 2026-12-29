import { expect, type Page, test } from "playwright/test";
import { createTicketWithKeyboard, gotoReady, signIn } from "./helpers";

/**
 * The comment composer rests as one quiet line, shows its action row while it is in use, and opens
 * the floating formatting bubble menu on selection. `M` focuses it from elsewhere on the page.
 * Needs the dev stack and the seeded demo workspace.
 */

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

async function openTicket(page: Page) {
  const key = await createTicketWithKeyboard(page, `Composer ${Date.now()}`);
  await gotoReady(page, `/w/demo/tickets/${key}`);
  const composer = page.locator('[data-slot="comment-composer"]').first();
  const field = composer.getByRole("textbox", { name: "Write a comment" });
  await expect(field).toBeVisible();
  return { composer, field, actions: composer.locator('[data-slot="comment-composer-actions"]') };
}

for (const size of [
  { name: "desktop", width: 1280, height: 800 },
  { name: "phone", width: 390, height: 800 },
]) {
  test(`an untouched composer is one line; focusing it shows Cancel and Comment (${size.name})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    const { composer, field, actions } = await openTicket(page);

    await expect(actions).toHaveCount(0);
    const resting = await composer.boundingBox();
    expect(resting?.height ?? 999).toBeLessThan(70);

    await field.click();
    await expect(actions).toBeVisible();
    await expect(actions.getByRole("button", { name: "Cancel" })).toBeVisible();
    await expect(actions.getByRole("button", { name: "Comment", exact: true })).toBeDisabled();

    // Cancel on an empty composer goes back to the quiet line.
    await actions.getByRole("button", { name: "Cancel" }).click();
    await expect(actions).toHaveCount(0);
  });

  test(`a text selection opens the floating formatting menu (${size.name})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    const { field, actions } = await openTicket(page);

    await field.click();
    await page.keyboard.type("Bold me");
    await page.keyboard.press("Shift+Home");
    const bold = page.getByRole("button", { name: "Bold", exact: true });
    await expect(bold).toBeVisible();
    await bold.click();
    await expect(field.locator("strong")).toContainText("Bold me");
    // The composer stays on one line and the page never scrolls sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(actions.getByRole("button", { name: "Comment", exact: true })).toBeInViewport();
  });
}

test("a typed draft survives blur and keeps the action row", async ({ page }) => {
  const { field, actions } = await openTicket(page);
  await field.click();
  await page.keyboard.type("draft that stays");
  await field.blur();
  await expect(field).toContainText("draft that stays");
  await expect(actions).toBeVisible();
  await expect(actions.getByRole("button", { name: "Comment", exact: true })).toBeEnabled();
});

test("M focuses the comment box, even from the Activity tab, and is ignored while typing", async ({ page }) => {
  const { field } = await openTicket(page);

  await page.getByRole("tab", { name: "Activity" }).click();
  await expect(field).toHaveCount(0);
  await page.keyboard.press("m");
  await expect(page.getByRole("textbox", { name: "Write a comment" }).first()).toBeFocused();

  // Typing an "m" into the box types it; it does not re-run the shortcut.
  await page.keyboard.type("mmm");
  await expect(page.getByRole("textbox", { name: "Write a comment" }).first()).toContainText("mmm");
});

test("Escape leaves an empty composer", async ({ page }) => {
  const { field, actions } = await openTicket(page);
  await field.click();
  await expect(actions).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(actions).toHaveCount(0);
});
