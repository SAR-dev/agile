import { Client } from "pg";
import { type BrowserContext, expect, type Page, test } from "playwright/test";
import { codeHash, newToken, sha256Hex } from "../lib/auth/crypto";
import { now } from "../lib/time";

const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://postgres:dev@localhost:55432/app";
const EMAIL = "owner@example.test";
const CODE = "424242";

/**
 * Signs in by writing a login code straight into the dev database and redeeming it,
 * so this spec needs the app and the database but not Mailpit. Dev database only.
 */
async function signIn(context: BrowserContext, baseURL: string): Promise<void> {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query("DELETE FROM login_codes WHERE email = $1", [EMAIL]);
    await client.query(
      `INSERT INTO login_codes (email, code_hash, token_hash, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [EMAIL, codeHash(EMAIL, CODE), sha256Hex(newToken()), new Date(now().getTime() + 10 * 60 * 1000), now()],
    );
  } finally {
    await client.end();
  }

  const response = await context.request.post(`${baseURL}/api/auth/verify-code`, {
    data: { email: EMAIL, code: CODE },
    headers: { Origin: baseURL },
  });
  if (!response.ok()) throw new Error(`Could not start a session: ${await response.text()}`);
}

/** Create an issue with `C`, a summary and Enter; returns the new key. */
async function createIssueWithKeyboard(page: Page, summary: string): Promise<string> {
  await page.goto("/w/demo/p/DEMO/board");
  // The shortcut listener attaches during hydration; wait for the shell to be live.
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("c");

  const dialog = page.getByRole("dialog", { name: /New issue in/ });
  await expect(dialog).toBeVisible();
  // Focus starts on Summary, not on Project.
  await expect(page.getByLabel("Summary")).toBeFocused();
  await page.keyboard.type(summary);
  await page.keyboard.press("Enter");

  await expect(dialog).toBeHidden();
  const toast = (await page.getByText(/DEMO-\d+ created/).textContent()) ?? "";
  const key = toast.match(/DEMO-\d+/)?.[0];
  if (!key) throw new Error(`No issue key in "${toast}"`);
  return key;
}

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("creates an issue with only the keyboard", async ({ page }) => {
  const summary = `Keyboard created ${Date.now()}`;
  const key = await createIssueWithKeyboard(page, summary);

  expect(key).toMatch(/^DEMO-\d+$/);
  await expect(page.getByText(summary)).toBeVisible();
});

test("keeps description formatting across save and reload", async ({ page }) => {
  // A fresh issue every run, so the assertion never depends on earlier saves.
  const key = await createIssueWithKeyboard(page, `Format ${Date.now()}`);
  await page.goto(`/w/demo/issues/${key}`);
  await page.waitForLoadState("networkidle");

  // One word, so selecting it is a single word-wise keystroke.
  const marker = `roundtrip${Date.now()}`;
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.locator(".ProseMirror");
  await editor.click();
  await page.keyboard.type(marker);
  await page.keyboard.press("Control+Shift+ArrowLeft");
  await page.keyboard.press("Control+B");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Description saved")).toBeVisible();

  await page.reload();
  // Read mode shows the stored document itself, not a reduced rendering of it.
  await expect(page.locator(".ProseMirror strong", { hasText: marker })).toBeVisible();
});

test("pastes or browses one file into the attachments", async ({ page }) => {
  const key = await createIssueWithKeyboard(page, `Upload ${Date.now()}`);
  await page.goto(`/w/demo/issues/${key}`);
  // The file input's handler only exists once the page has hydrated.
  await page.waitForLoadState("networkidle");

  const name = `e2e-upload-${Date.now()}.txt`;
  await page.setInputFiles('input[type="file"]', {
    name,
    mimeType: "text/plain",
    buffer: Buffer.from("hello from the end-to-end test"),
  });

  await expect(page.getByText(name)).toBeVisible();
  await expect(page.getByText("Uploaded").first()).toBeVisible();
  await expect(page.getByRole("button", { name: `Delete ${name}` })).toBeVisible();
});
