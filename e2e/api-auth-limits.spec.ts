import { readFileSync } from "node:fs";
import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

test("every cron job endpoint rejects unauthenticated calls", async ({ request }) => {
  const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: { path: string }[] };
  const paths = [...new Set(vercel.crons.map((cron) => cron.path))];
  expect(paths.length).toBeGreaterThan(0);
  for (const path of paths) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(401);
  }
});

test("the API error envelope shapes unauthenticated failures", async ({ request }) => {
  const response = await request.get("/api/v1/workspaces/demo/projects");
  expect(response.status()).toBe(401);
  const body = (await response.json()) as { error: { code: string; message: string } };
  expect(body.error.code).toBe("unauthorized");
  expect(body.error.message).toBeTruthy();
});

test("a minted API token is rate limited at 300 requests per minute", async ({ context, page, baseURL }) => {
  test.setTimeout(180_000);
  await signIn(context, baseURL ?? "http://localhost:4000");
  const stamp = Date.now();
  const tokenName = `e2e-ratelimit-${stamp}`;

  await gotoReady(page, "/w/demo/settings/tokens");
  await page.locator("#new-token-name").fill(tokenName);
  await page.getByRole("button", { name: "Create token" }).click();
  await expect(page.getByText("Copy this token now")).toBeVisible();
  const plain = await page.getByLabel(/Copy this token now/).inputValue();
  expect(plain.startsWith("agt_")).toBe(true);
  await page.getByRole("button", { name: "Done" }).click();

  const headers = { Authorization: `Bearer ${plain}` };
  try {
    let saw429 = false;
    let saw200 = 0;
    for (let i = 0; i < 340 && !saw429; i += 1) {
      const response = await page.request.get("/api/v1/workspaces/demo/projects", { headers });
      if (response.status() === 429) {
        const body = (await response.json()) as { error: { code: string } };
        expect(body.error.code).toBe("rate_limited");
        saw429 = true;
      } else {
        expect(response.status()).toBe(200);
        saw200 += 1;
      }
    }
    expect(saw200).toBeGreaterThan(0);
    expect(saw429).toBe(true);
  } finally {
    const row = page.locator("div").filter({ hasText: tokenName }).last();
    await row
      .getByRole("button", { name: "Revoke" })
      .click()
      .catch(() => undefined);
  }
});
