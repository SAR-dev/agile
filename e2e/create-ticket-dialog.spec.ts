import { expect, type Page, test } from "playwright/test";
import { signIn } from "./helpers";

/**
 * The create-ticket form is long (description, pickers, date). On a short or phone-sized
 * screen the header and footer must stay on screen and the body must scroll to its last field.
 * Needs the dev stack and the seeded demo workspace.
 */

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

async function openCreateDialog(page: Page) {
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /\+ Create/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: /New ticket in/ });
  await dialog.waitFor({ state: "visible" });
  return dialog;
}

for (const size of [
  { name: "short desktop", width: 1280, height: 480 },
  { name: "phone", width: 390, height: 520 },
]) {
  test(`create ticket dialog scrolls and keeps its footer visible (${size.name})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    const dialog = await openCreateDialog(page);
    const body = dialog.locator('[data-slot="create-ticket-dialog-body"]');
    const create = dialog.getByRole("button", { name: /^Create/ });

    // The dialog never grows past the screen, so the footer button is on screen.
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(size.height + 1);
    await expect(create).toBeInViewport();
    // On a phone the dialog is a bottom sheet that spans the full width (not a left-aligned, narrower box).
    if (size.width < 640) {
      expect(box?.x ?? -1).toBeLessThanOrEqual(1);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(size.width - 1);
    }

    // The body is the scroller: it has more content than room, and it really scrolls.
    const before = await body.evaluate((element) => ({ client: element.clientHeight, scroll: element.scrollHeight }));
    expect(before.scroll).toBeGreaterThan(before.client);
    await body.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    expect(await body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);

    // The last control is reachable and the footer is still on screen afterwards.
    await expect(dialog.getByLabel("Due date")).toBeInViewport();
    await expect(create).toBeInViewport();
  });
}
