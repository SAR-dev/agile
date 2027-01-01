import { readFileSync } from "node:fs";
import { type Browser, expect, test } from "playwright/test";
import { addMember, addProjectMember, countUserNotifications, deleteProjectMember, setEmailDigest, setUserTimezone } from "./fixtures";
import { createTicketWithKeyboard, gotoReady, signIn, signInAs } from "./helpers";
import { waitForMessage } from "./mailpit";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("H1: full-text search finds tickets and an exact key redirects", async ({ page }) => {
  const summary = `Searchable ${Date.now()}`;
  const key = await createTicketWithKeyboard(page, summary);

  await page.goto(`/w/demo/search?q=${encodeURIComponent(summary)}`);
  await expect(page.getByLabel("Search query")).toHaveValue(summary);
  await expect(page.getByText(summary).first()).toBeVisible();

  await page.goto(`/w/demo/search?q=${key}`);
  await expect(page).toHaveURL(new RegExp(`/w/demo/tickets/${key}$`));
});

test("H3: the bell and inbox show unread notifications and mark them read", async ({ browser, baseURL }) => {
  test.setTimeout(90_000);
  const url = baseURL ?? "http://localhost:4000";
  const author = await browser.newContext({ baseURL: url });
  let key = "";
  try {
    await signIn(author, url);
    const page = await author.newPage();
    key = await createTicketWithKeyboard(page, `Mention bell ${Date.now()}`);
    await page.goto(`/w/demo/tickets/${key}`);
    await page.getByLabel("Write a comment").fill("@member@example.test please review");
    await page.keyboard.press("Control+Enter");
    await expect(page.getByText("@member@example.test please review")).toBeVisible();
  } finally {
    await author.close();
  }

  const recipient = await browser.newContext({ baseURL: url });
  try {
    await signInAs(recipient, url, "member@example.test");
    const page = await recipient.newPage();
    await page.goto("/w/demo");
    const bell = page.getByRole("button", { name: /Notifications/ });
    await expect(bell).toHaveAttribute("aria-label", /unread/);
    await bell.click();
    await expect(page.getByText("Notifications").first()).toBeVisible();
    await page.getByRole("button", { name: "Mark all read" }).click();

    await page.goto("/w/demo/notifications");
    await expect(page.getByRole("heading", { name: "Notifications", level: 1 })).toBeVisible();
    await page.getByRole("link", { name: /^Unread/ }).click();
    await expect(page.getByText("You're all caught up").or(page.getByText("No notifications"))).toBeVisible();
  } finally {
    await recipient.close();
  }
});

async function freshRecipient(browser: Browser, baseURL: string, prefix: string) {
  const email = `${prefix}-${Date.now()}@example.test`;
  await addMember(email, `${prefix} recipient`, "demo", "member");
  // DEMO is restricted (owner-only rows): unlisted members get no ticket
  // notifications at all, so list the fresh recipient on the project.
  await addProjectMember(email);
  await setEmailDigest(email, "off");
  const context = await browser.newContext({ baseURL });
  await signInAs(context, baseURL, email);
  return { context, email };
}

async function mentionFromOwner(browser: Browser, baseURL: string, email: string, marker: string): Promise<string> {
  const author = await browser.newContext({ baseURL });
  try {
    await signIn(author, baseURL);
    const page = await author.newPage();
    const key = await createTicketWithKeyboard(page, `Mention target ${marker}`);
    await gotoReady(page, `/w/demo/tickets/${key}`);
    await page.getByLabel("Write a comment").fill(`@${email} ${marker}`);
    await page.keyboard.press("Control+Enter");
    await expect(page.getByText(`@${email} ${marker}`)).toBeVisible();
    return key;
  } finally {
    await author.close();
  }
}

test("inbox: snooze and archive persist across reload; Mentions tab filters", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const url = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  const marker = `snooze-check-${stamp}`;
  const recipient = await freshRecipient(browser, url, "snooze-recipient");
  try {
    await mentionFromOwner(browser, url, recipient.email, marker);
    const page = await recipient.context.newPage();
    await gotoReady(page, `/w/demo/notifications?fresh=${stamp}`);
    await expect(page.getByText(marker).first()).toBeVisible({ timeout: 15_000 });

    // The Mentions filter (sidebar) shows the mention; All is the default view.
    await page.getByRole("link", { name: /^Mentions/ }).click();
    await expect(page.getByText(marker).first()).toBeVisible();
    await page.getByRole("link", { name: "All", exact: true }).click();
    await expect(page.getByText(marker).first()).toBeVisible();

    // Snooze until tomorrow: leaves All, appears under Snoozed, survives reload.
    // Exact: the recipient is named "snooze-recipient", so a substring match could
    // also hit the sidenav's account trigger, which comes first in the DOM.
    await page.getByRole("button", { name: "Snooze", exact: true }).first().click();
    await page.getByRole("button", { name: "Tomorrow" }).click();
    await expect(page.getByText(marker).first()).toBeHidden();
    await page.getByRole("link", { name: /^Snoozed/ }).click();
    await expect(page.getByText(marker).first()).toBeVisible();
    await expect(page.getByText(/Snoozed until/)).toBeVisible();
    await gotoReady(page, `/w/demo/notifications?fresh=${stamp + 1}`);
    await page.getByRole("link", { name: /^Snoozed/ }).click();
    await expect(page.getByText(marker).first()).toBeVisible();

    // Archive: leaves Snoozed, appears under Archived, survives reload.
    await page.getByRole("button", { name: "Archive" }).first().click();
    await expect(page.getByText(marker).first()).toBeHidden();
    await page.getByRole("link", { name: "Archived", exact: true }).click();
    await expect(page.getByText(marker).first()).toBeVisible();
    await gotoReady(page, `/w/demo/notifications?fresh=${stamp + 2}`);
    await page.getByRole("link", { name: "Archived", exact: true }).click();
    await expect(page.getByText(marker).first()).toBeVisible();

    // Unarchive returns it to All.
    await page.getByRole("button", { name: "Unarchive" }).first().click();
    await page.getByRole("link", { name: "All", exact: true }).click();
    await expect(page.getByText(marker).first()).toBeVisible();
  } finally {
    // DEMO must return to its unrestricted seeded state (no project rows).
    await deleteProjectMember(recipient.email).catch(() => undefined);
    await recipient.context.close();
  }
});

test("inbox: the bell updates live via SSE without a reload", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const url = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  const recipient = await freshRecipient(browser, url, "sse-recipient");
  const author = await browser.newContext({ baseURL: url });
  try {
    const page = await recipient.context.newPage();
    await gotoReady(page, "/w/demo");
    const bell = page.getByRole("button", { name: /Notifications/ });
    await expect(bell).toHaveAttribute("aria-label", "Notifications");

    await signIn(author, url);
    const authorPage = await author.newPage();
    const key = await createTicketWithKeyboard(authorPage, `SSE mention target ${stamp}`);
    await gotoReady(authorPage, `/w/demo/tickets/${key}`);
    await authorPage.getByLabel("Write a comment").fill(`@${recipient.email} live bell check ${stamp}`);
    await authorPage.keyboard.press("Control+Enter");
    await expect(authorPage.getByText(`live bell check ${stamp}`)).toBeVisible();

    // No navigation on the recipient page: the unread badge must flip live.
    await expect(bell).toHaveAttribute("aria-label", /unread/, { timeout: 30_000 });
    await page.reload();
    await expect(bell).toHaveAttribute("aria-label", /unread/);
  } finally {
    await deleteProjectMember(recipient.email).catch(() => undefined);
    await recipient.context.close();
    await author.close();
  }
});

test("H5: a mention notification email is delivered by the worker", async ({ context, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  await signIn(context, url);
  const page = await context.newPage();
  const summary = `Email mention ${Date.now()}`;
  const key = await createTicketWithKeyboard(page, summary);
  const since = Date.now() - 1000;

  await page.goto(`/w/demo/tickets/${key}`);
  await page.getByLabel("Write a comment").fill("@member@example.test email check");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("@member@example.test email check")).toBeVisible();

  // Match on this ticket's unique title: another test's mention email for the
  // same recipient can still be in flight and arrive after `since`.
  const message = await waitForMessage("member@example.test", summary, since, 90_000);
  expect(message.text).toContain(key);
});

function jobSecret(): string {
  // The dedicated job bearer (JOB_SECRET, CRON_SECRET fallback) — the app
  // deliberately does not accept AUTH_SECRET on /api/jobs/* any more.
  if (process.env.JOB_SECRET) return process.env.JOB_SECRET;
  if (process.env.CRON_SECRET) return process.env.CRON_SECRET;
  try {
    const text = readFileSync(".env", "utf8");
    const fromFile = /^JOB_SECRET=(.*)$/m.exec(text)?.[1]?.trim() || /^CRON_SECRET=(.*)$/m.exec(text)?.[1]?.trim();
    if (fromFile) return fromFile;
  } catch {
    // CI injects no .env; the CI job env provides JOB_SECRET instead.
  }
  return "dev-only-job-secret-change-me";
}

test("digest: a daily-digest user gets one batched unread-update email from the digest job", async ({ page, context, baseURL }) => {
  test.setTimeout(240_000);
  const url = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  const email = `digest-recipient-${stamp}@example.test`;
  await addMember(email, "Digest Recipient", "demo", "member");
  await addProjectMember(email);
  await setEmailDigest(email, "daily");
  await setUserTimezone(email, "UTC");
  try {
    const summary = `Digest mention ${stamp}`;
    const key = await createTicketWithKeyboard(page, summary);
    const since = Date.now() - 1000;
    await gotoReady(page, `/w/demo/tickets/${key}`);
    await page.getByLabel("Write a comment").fill(`@${email} digest check ${stamp}`);
    await page.keyboard.press("Control+Enter");
    await expect(page.getByText(`digest check ${stamp}`)).toBeVisible();
    // The comment renders before the mention fan-out row lands; wait for it.
    await expect.poll(() => countUserNotifications(email, "mentioned"), { timeout: 15_000 }).toBe(1);

    // Fire the digest job with a fixed 08:00 UTC timestamp (the user's digest
    // hour) instead of waiting for the hourly worker tick at a real 08:00.
    const at = new Date();
    at.setUTCHours(8, 0, 0, 0);
    const job = await context.request.post(`${url}/api/jobs/digest`, {
      headers: { Authorization: `Bearer ${jobSecret()}` },
      data: { at: at.toISOString() },
    });
    expect(job.status()).toBe(200);
    const result = (await job.json()) as { sent: number; notifications: number };
    expect(result.notifications).toBeGreaterThanOrEqual(1);

    const message = await waitForMessage(email, "unread update", since, 180_000);
    expect(message.text).toContain(key);
  } finally {
    await setEmailDigest(email, "off").catch(() => undefined);
    await deleteProjectMember(email).catch(() => undefined);
  }
});
