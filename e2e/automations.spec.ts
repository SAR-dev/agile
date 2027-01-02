import { expect, test } from "playwright/test";
import { createTicketWithKeyboard, gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

/** The settings page opens on Recipes until a rule exists; switch to Rules explicitly. */
async function openRules(page: import("playwright/test").Page) {
  await page.getByRole("tab", { name: "Automation rules" }).click();
}

test("D16: webhook subscriptions and automation rules can be managed and fire", async ({ page }) => {
  const stamp = Date.now();
  const hookUrl = `https://example.com/hooks/e2e-${stamp}`;

  await page.goto("/w/demo/settings/webhooks");
  await page.waitForLoadState("networkidle");
  await page.locator("#new-webhook-url").fill(hookUrl);
  await page.getByRole("button", { name: "Add subscription" }).click();
  await expect(page.getByText("Webhook subscription created")).toBeVisible();
  await expect(page.getByText(hookUrl)).toBeVisible();

  await page.goto("/w/demo/settings/automations");
  await page.waitForLoadState("networkidle");
  await openRules(page);
  await page.locator("#new-rule-name").fill(`Bugs are high ${stamp}`);
  // Structured pickers (A11b): add a type=bug condition row.
  await page.getByRole("button", { name: "Add condition" }).click();
  await page.getByLabel("Field").first().click();
  await page.getByRole("option", { name: "Type" }).click();
  await page.getByLabel("Value").first().click();
  await page.getByRole("option", { name: "Bug" }).click();
  await page.getByRole("button", { name: "Create rule" }).click();
  await expect(page.getByText("Rule created")).toBeVisible();

  // A bug created now gets its priority raised by the rule.
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("c");
  const dialog = page.getByRole("dialog", { name: /New ticket in/ });
  try {
    await dialog.waitFor({ state: "visible", timeout: 8_000 });
  } catch {
    await page
      .getByRole("button", { name: /\+ Create/ })
      .first()
      .click();
    await dialog.waitFor({ state: "visible" });
  }
  await dialog.getByLabel("Summary").fill(`Automation probe ${stamp}`);
  await dialog.getByLabel("Type").click();
  await page.getByRole("option", { name: "Bug" }).click();
  await dialog.getByRole("button", { name: "Create ticket" }).click();
  await dialog.waitFor({ state: "hidden" });
  const toast = page.getByText(/DEMO-\d+ created/);
  await expect(toast).toBeVisible();
  const key = (await toast.textContent())?.match(/DEMO-\d+/)?.[0];
  expect(key).toBeTruthy();

  await page.goto(`/w/demo/tickets/${key}`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: /^Priority: High/ })).toBeVisible({ timeout: 10_000 });

  // The firing is recorded in the run history (A11b).
  await gotoReady(page, "/w/demo/settings/automations");
  await page.getByRole("tab", { name: "Run history" }).click();
  await expect(page.getByRole("heading", { name: "Run history" })).toBeVisible();
  const runRow = page
    .locator("div")
    .filter({ hasText: `Bugs are high ${stamp}` })
    .filter({ hasText: key })
    .last();
  await expect(runRow).toContainText("Ticket created");
  await expect(runRow.getByRole("link", { name: key })).toBeVisible();
  await expect(runRow).toContainText("Succeeded");
});

test("automations: dry run reports a match count without creating a rule", async ({ page }) => {
  await gotoReady(page, "/w/demo/settings/automations");
  await openRules(page);
  const ruleRowsBefore = await page.getByText("Delete", { exact: true }).count();
  await page.getByRole("button", { name: "Add condition" }).click();
  await page.getByLabel("Field").first().click();
  await page.getByRole("option", { name: "Type" }).click();
  await page.getByLabel("Value").first().click();
  await page.getByRole("option", { name: "Epic" }).click();
  await page.getByRole("button", { name: "Dry run" }).click();
  const status = page.getByRole("status").filter({ hasText: "match" });
  await expect(status).toBeVisible();
  const match = /(\d+) of (\d+) match/.exec(await status.textContent().then((text) => text ?? ""));
  expect(match).toBeTruthy();
  expect(Number(match?.[1])).toBeGreaterThanOrEqual(1);
  expect(Number(match?.[2])).toBeGreaterThanOrEqual(Number(match?.[1]));
  await expect(page.getByText("Delete", { exact: true })).toHaveCount(ruleRowsBefore);
});

test("automations: a rule can be edited, saved and reopened with its changes", async ({ page }) => {
  const stamp = Date.now();
  const ruleName = `Editable rule ${stamp}`;
  const renamed = `Renamed rule ${stamp}`;
  await gotoReady(page, "/w/demo/settings/automations");
  await openRules(page);
  await page.locator("#new-rule-name").fill(ruleName);
  await page.getByRole("button", { name: "Create rule" }).click();
  await expect(page.getByText("Rule created")).toBeVisible();

  // Reopen the rule in the form and save a change (Phase 1: edit reuses the create form).
  const row = page.locator("li").filter({ hasText: ruleName });
  await row.getByRole("button", { name: "Edit", exact: true }).click();
  const form = page.getByRole("form", { name: "Edit rule" });
  await expect(form).toBeVisible();
  await expect(page.locator("#new-rule-name")).toHaveValue(ruleName);
  await page.locator("#new-rule-name").fill(renamed);
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Rule saved")).toBeVisible();

  // The new name survives a reload, and reopening still round-trips the form.
  await page.reload();
  await page.waitForLoadState("networkidle");
  const saved = page.locator("li").filter({ hasText: renamed });
  await expect(saved).toBeVisible();
  await expect(page.locator("li").filter({ hasText: ruleName })).toHaveCount(0);
  await saved.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.locator("#new-rule-name")).toHaveValue(renamed);
  await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
});

test("automations: a manual rule runs as a custom action from the ticket page", async ({ page }) => {
  const stamp = Date.now();
  const ruleName = `Start work ${stamp}`;
  await gotoReady(page, "/w/demo/settings/automations");
  await openRules(page);
  await page.locator("#new-rule-name").fill(ruleName);
  await page.locator("#new-rule-trigger").click();
  await page.getByRole("option", { name: "Manual (run from the ticket)" }).click();
  await page.getByRole("button", { name: "Create rule" }).click();
  await expect(page.getByText("Rule created")).toBeVisible();

  const key = await createTicketWithKeyboard(page, `Manual action probe ${stamp}`);
  await gotoReady(page, `/w/demo/tickets/${key}`);
  const actions = page.getByRole("button", { name: "Actions", exact: true });
  await expect(actions).toBeVisible();
  await actions.click();
  await page.getByRole("menuitem", { name: ruleName }).click();
  await expect(page.getByRole("button", { name: /^Priority: High/ })).toBeVisible({ timeout: 10_000 });
  await page.reload();
  await expect(page.getByRole("button", { name: /^Priority: High/ })).toBeVisible({ timeout: 10_000 });
});
