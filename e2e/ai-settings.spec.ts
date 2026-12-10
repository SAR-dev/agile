import { expect, test } from "playwright/test";
import { clearRateLimits, configureAiSettings, MOCK_AI_BASE_URL, MOCK_AI_KEY, MOCK_AI_MODEL, resetAiSettings } from "./fixtures";
import { signIn, signInAs } from "./helpers";

const MEMBER = "member@example.test";

test.beforeEach(async ({ context, baseURL }) => {
  await clearRateLimits("ai:");
  await resetAiSettings();
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test.afterEach(async () => {
  await resetAiSettings();
});

test("an owner saves the AI server, sees the masked key, tests it, and enabling persists", async ({ page }) => {
  await page.goto("/w/demo/settings/ai");
  await expect(page.getByText("No AI server is configured for this workspace yet.")).toBeVisible();

  await page.getByLabel("Base URL").fill(MOCK_AI_BASE_URL);
  await page.getByLabel("Model").fill(MOCK_AI_MODEL);
  await page.getByLabel("API key").fill(MOCK_AI_KEY);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("AI settings saved")).toBeVisible();

  // The key is write-only: only the mask and the "stored" state come back.
  await expect(page.getByText("Stored key")).toBeVisible();
  await expect(page.getByText("••••••••")).toBeVisible();
  await expect(page.getByLabel("API key")).toHaveValue("");

  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText("Connection works")).toBeVisible();

  const enabled = page.getByRole("switch", { name: "Enabled" });
  await enabled.click();
  await expect(enabled).toBeChecked();

  await page.reload();
  await expect(page.getByLabel("Base URL")).toHaveValue(MOCK_AI_BASE_URL);
  await expect(page.getByLabel("Model")).toHaveValue(MOCK_AI_MODEL);
  await expect(page.getByRole("switch", { name: "Enabled" })).toBeChecked();
  await expect(page.getByText("Stored key")).toBeVisible();
  await expect(page.getByText("••••••••")).toBeVisible();
});

test("a member sees the AI configuration read-only and no key", async ({ context, page, baseURL }) => {
  await configureAiSettings("demo", { enabled: true });
  await signInAs(context, baseURL ?? "http://localhost:4000", MEMBER);
  await page.goto("/w/demo/settings/ai");

  await expect(page.getByText(/Only owners can change workspace settings/)).toBeVisible();
  await expect(page.getByLabel("Base URL")).not.toBeEditable();
  await expect(page.getByLabel("Base URL")).toHaveValue(MOCK_AI_BASE_URL);
  await expect(page.getByLabel("Model")).not.toBeEditable();
  await expect(page.getByLabel("API key")).toHaveValue("");
  await expect(page.getByRole("switch", { name: "Enabled" })).toBeDisabled();

  // The member can see that a key is stored, but there is no way to read or change it.
  await expect(page.getByText("Stored key")).toBeVisible();
  await expect(page.getByText("••••••••")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Test connection" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove configuration" })).toHaveCount(0);
});
