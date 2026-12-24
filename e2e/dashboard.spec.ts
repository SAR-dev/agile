import { expect, test } from "playwright/test";
import { assignTicket } from "./fixtures";
import { createTicketWithKeyboard, gotoReady, signIn, signInAs } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("D14: the dashboard URL redirects to Home, which carries its widgets, and sprint reports render", async ({ page }) => {
  await page.goto("/w/demo/dashboard");
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/w\/demo$/);
  // Home shows one view at a time; the sidebar picks it. Assigned is the default.
  const aside = page.locator("aside");
  await expect(page.getByRole("heading", { name: "Assigned to me" })).toBeVisible();
  for (const [entry, heading] of [
    ["Active sprints", "Active sprints"],
    ["Activity", "Recent activity"],
    ["Saved views", "Saved views"],
  ] as const) {
    await aside.getByRole("link", { name: entry }).click();
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }

  await page.goto("/w/demo/p/DEMO/sprints");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Velocity" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Cumulative flow/ })).toBeVisible();
});

test("home widgets show assigned, watching and mentioned tickets", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const url = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  const watchingTitle = `Home watching ${stamp}`;
  const assignedTitle = `Home assigned ${stamp}`;
  const mentionedTitle = `Home mentioned ${stamp}`;

  await createTicketWithKeyboard(page, watchingTitle);
  const assignedKey = await createTicketWithKeyboard(page, assignedTitle);
  await assignTicket(assignedKey, "owner@example.test");
  const mentionedKey = await createTicketWithKeyboard(page, mentionedTitle);

  const member = await browser.newContext({ baseURL: url });
  try {
    await signInAs(member, url, "member@example.test");
    const memberPage = await member.newPage();
    await gotoReady(memberPage, `/w/demo/tickets/${mentionedKey}`);
    await memberPage.getByLabel("Write a comment").fill(`@owner@example.test home widget check ${stamp}`);
    await memberPage.keyboard.press("Control+Enter");
    await expect(memberPage.getByText(`home widget check ${stamp}`)).toBeVisible();
  } finally {
    await member.close();
  }

  await gotoReady(page, `/w/demo?fresh=${stamp}`);
  const section = (title: string) => page.locator('[data-slot="home-section-card"]', { has: page.getByRole("heading", { name: title }) });
  const aside = page.locator("aside");
  await expect(section("Assigned to me")).toContainText(assignedTitle);
  await aside.getByRole("link", { name: "Watching" }).click();
  await expect(section("Watching")).toContainText(watchingTitle);
  await aside.getByRole("link", { name: "Mentions and replies" }).click();
  // The mention row carries the actor, the ticket key and the comment, not the title.
  await expect(section("Mentions and replies")).toContainText(mentionedKey);
  await expect(section("Mentions and replies")).toContainText(`home widget check ${stamp}`);
});
