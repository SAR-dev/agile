import { expect, type Page, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

/** The feed URL starts masked behind SecretReveal's reveal toggle. */
async function revealedFeedPath(page: Page, previous?: string): Promise<string> {
  const code = page.locator("[data-slot='secret-reveal'] code");
  for (let i = 0; i < 25; i += 1) {
    const text = (await code.textContent().catch(() => null)) ?? "";
    const match = text.match(/\/api\/feed\/[A-Za-z0-9_-]+\.ics/);
    if (match && match[0] !== previous) return match[0];
    const reveal = page.getByRole("button", { name: "Reveal secret" });
    if (await reveal.isVisible().catch(() => false)) await reveal.click();
    await page.waitForTimeout(300);
  }
  throw new Error("feed URL never revealed");
}

test("calendar feed: create, subscribe-shaped fetch, rotate invalidates the old link", async ({ context, page, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
  await gotoReady(page, "/account/notifications");
  await expect(page.getByRole("heading", { name: "Calendar feed" })).toBeVisible();

  const feedButton = page.getByRole("button", { name: /feed link/i });
  if (await feedButton.isVisible().catch(() => false)) {
    await feedButton.click();
    // With a feed already active the button rotates instead of creating, and the
    // rotation asks first; the URL is only revealed once it has completed.
    const confirm = page.getByRole("alertdialog").getByRole("button", { name: "Rotate feed link" });
    if (await confirm.count()) await confirm.click();
  } else {
    await page.getByRole("button", { name: "Rotate feed link" }).click();
  }

  const firstPath = await revealedFeedPath(page);
  const first = await page.request.get(firstPath);
  expect(first.status()).toBe(200);
  expect(await first.text()).toContain("BEGIN:VCALENDAR");

  await page.getByRole("button", { name: "Rotate secret" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Rotate secret" }).click();
  const secondPath = await revealedFeedPath(page, firstPath);
  expect(secondPath).not.toBe(firstPath);

  const oldFeed = await page.request.get(firstPath);
  expect(oldFeed.status()).toBe(404);
  const newFeed = await page.request.get(secondPath);
  expect(newFeed.status()).toBe(200);
  expect(await newFeed.text()).toContain("BEGIN:VCALENDAR");
});
