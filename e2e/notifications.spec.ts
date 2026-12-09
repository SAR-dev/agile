import { expect, test } from "playwright/test";
import { createIssueWithKeyboard, signIn, signInAs } from "./helpers";
import { waitForMessage } from "./mailpit";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("H1: full-text search finds issues and an exact key redirects", async ({ page }) => {
  const summary = `Searchable ${Date.now()}`;
  const key = await createIssueWithKeyboard(page, summary);

  await page.goto(`/w/demo/search?q=${encodeURIComponent(summary)}`);
  await expect(page.getByLabel("Search query")).toHaveValue(summary);
  await expect(page.getByText(summary).first()).toBeVisible();

  await page.goto(`/w/demo/search?q=${key}`);
  await expect(page).toHaveURL(new RegExp(`/w/demo/issues/${key}$`));
});

test("H3: the bell and inbox show unread notifications and mark them read", async ({ browser, baseURL }) => {
  test.setTimeout(90_000);
  const url = baseURL ?? "http://localhost:4000";
  const author = await browser.newContext({ baseURL: url });
  let key = "";
  try {
    await signIn(author, url);
    const page = await author.newPage();
    key = await createIssueWithKeyboard(page, `Mention bell ${Date.now()}`);
    await page.goto(`/w/demo/issues/${key}`);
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
    await page.getByRole("tab", { name: "Unread", exact: true }).click();
    await expect(page.getByText("You're all caught up").or(page.getByText("No notifications"))).toBeVisible();
  } finally {
    await recipient.close();
  }
});

test("H5: a mention notification email is delivered by the worker", async ({ context, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  await signIn(context, url);
  const page = await context.newPage();
  const summary = `Email mention ${Date.now()}`;
  const key = await createIssueWithKeyboard(page, summary);
  const since = Date.now() - 1000;

  await page.goto(`/w/demo/issues/${key}`);
  await page.getByLabel("Write a comment").fill("@member@example.test email check");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("@member@example.test email check")).toBeVisible();

  // Match on this issue's unique title: another test's mention email for the
  // same recipient can still be in flight and arrive after `since`.
  const message = await waitForMessage("member@example.test", summary, since);
  expect(message.text).toContain(key);
});
