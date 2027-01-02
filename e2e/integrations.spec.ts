import { createHmac } from "node:crypto";
import { expect, test } from "playwright/test";
import { createTicketWithKeyboard, gotoReady, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

async function revealedSecret(page: import("playwright/test").Page): Promise<string> {
  const reveal = page.locator('[data-slot="secret-reveal"]');
  await expect(reveal).toBeVisible();
  const code = reveal.locator("code");
  if ((await code.textContent())?.includes("•")) {
    await reveal.getByRole("button", { name: "Reveal secret" }).click();
  }
  const secret = (await code.textContent())?.trim() ?? "";
  expect(secret.length).toBeGreaterThan(10);
  expect(secret).not.toContain("•");
  return secret;
}

/** Hand-made endpoints sit in the collapsed "Advanced" section. */
async function openAdvanced(page: import("playwright/test").Page) {
  await page.locator("summary", { hasText: "Advanced" }).click();
}

/** Creates an inbound endpoint through the settings UI and returns its revealed secret. */
async function createEndpoint(page: import("playwright/test").Page, name: string, provider = "github"): Promise<string> {
  await gotoReady(page, "/w/demo/settings/git");
  await openAdvanced(page);
  await page.locator("#new-endpoint-name").fill(name);
  if (provider !== "github") {
    await page.locator("#new-endpoint-provider").click();
    await page.getByRole("option", { name: provider }).click();
  }
  await page.getByRole("button", { name: "Add endpoint" }).click();
  await expect(page.getByText("Endpoint created")).toBeVisible();
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  return revealedSecret(page);
}

test("inbound endpoints: create shows the secret once, rotate replaces it, disable persists, delete removes", async ({ page }) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const name = `E2E inbound ${stamp}`;
  const secret = await createEndpoint(page, name);

  // Rotate: a different secret is revealed for the same row.
  const row = page.locator("div").filter({ hasText: name }).filter({ hasText: "github" }).last();
  await row.getByRole("button", { name: "Rotate secret" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Rotate secret" }).click();
  await expect.poll(async () => revealedSecret(page), { timeout: 15_000 }).not.toBe(secret);

  // Disable persists across reload. (Radix checkbox: click + wait for the
  // async server round-trip to flip aria-checked; uncheck() does not wait.)
  await row.getByRole("checkbox", { name: "Enabled" }).click();
  await expect(row.getByRole("checkbox", { name: "Enabled" })).toHaveAttribute("aria-checked", "false");
  await gotoReady(page, "/w/demo/settings/git");
  await openAdvanced(page);
  const reloadRow = page.locator("div").filter({ hasText: name }).filter({ hasText: "github" }).last();
  await expect(reloadRow.getByRole("checkbox", { name: "Enabled" })).not.toBeChecked();

  // Delete removes the row (and keeps shared-workspace signature checks cheap).
  await reloadRow.getByRole("button", { name: "Delete" }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText(name, { exact: true })).toHaveCount(0);
});

test("inbound receiver: a signed GitHub PR delivery links onto the ticket Development panel", async ({ page, context, baseURL }) => {
  test.setTimeout(90_000);
  const url = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  const key = await createTicketWithKeyboard(page, `Dev link probe ${stamp}`);

  await gotoReady(page, `/w/demo/tickets/${key}`);
  // The development panel is hidden while empty; it appears once the delivery links.
  const panel = page.locator('[data-slot="development-panel"]');

  const secret = await createEndpoint(page, `E2E github ${stamp}`);
  const title = `Fix ${key} login crash`;
  const rawBody = JSON.stringify({
    action: "opened",
    pull_request: {
      id: Number(`${stamp}`.slice(-9)),
      number: 7,
      title,
      html_url: "https://example.com/acme/app/pull/7",
      state: "open",
      draft: false,
      merged: false,
      head: { ref: "fix/login-crash" },
      user: { login: "e2e" },
    },
    repository: { full_name: "acme/app", html_url: "https://example.com/acme/app" },
  });
  const signature = createHmac("sha256", secret).update(rawBody).digest("hex");
  const delivery = await context.request.post(`${url}/api/integrations/github`, {
    data: rawBody,
    headers: {
      "content-type": "application/json",
      "x-hub-signature-256": `sha256=${signature}`,
      "x-github-delivery": `e2e-${stamp}`,
      "x-github-event": "pull_request",
    },
  });
  expect(delivery.status()).toBe(200);
  expect(await delivery.json()).toMatchObject({ ok: true, linked: 1 });

  await gotoReady(page, `/w/demo/tickets/${key}`);
  await expect(panel).toContainText(title);
  await expect(panel).toContainText("Open");
});
