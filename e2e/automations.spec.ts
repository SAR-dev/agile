import { expect, test } from "playwright/test";
import { signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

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
  const dialog = page.getByRole("dialog", { name: /New issue in/ });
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
  await dialog.getByRole("button", { name: "Create issue" }).click();
  await dialog.waitFor({ state: "hidden" });
  const toast = page.getByText(/DEMO-\d+ created/);
  await expect(toast).toBeVisible();
  const key = (await toast.textContent())?.match(/DEMO-\d+/)?.[0];
  expect(key).toBeTruthy();

  await page.goto(`/w/demo/issues/${key}`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: /^Priority: High/ })).toBeVisible({ timeout: 10_000 });
});
