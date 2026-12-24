import { expect, test } from "playwright/test";
import { signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("D15: an owner-minted read token lists projects, cannot write, and dies on revoke", async ({ page }) => {
  const stamp = Date.now();
  const tokenName = `e2e-reader-${stamp}`;

  await page.goto("/w/demo/settings/tokens");
  await page.waitForLoadState("networkidle");
  await page.locator("#new-token-name").fill(tokenName);
  await page.getByRole("button", { name: "Create token" }).click();
  await expect(page.getByText("Copy this token now")).toBeVisible();
  const plain = await page.getByLabel(/Copy this token now/).inputValue();
  expect(plain.startsWith("agt_")).toBe(true);
  await page.getByRole("button", { name: "Done" }).click();

  const headers = { Authorization: `Bearer ${plain}` };
  const list = await page.request.get("/api/v1/workspaces/demo/projects", { headers });
  expect(list.status()).toBe(200);
  const projects = (await list.json()) as { key: string }[];
  expect(projects.map((project) => project.key)).toContain("DEMO");

  const write = await page.request.post("/api/v1/workspaces/demo/projects/DEMO/tickets", {
    headers,
    data: { title: `should fail ${stamp}` },
  });
  expect(write.status()).toBe(403);

  const row = page.locator("div").filter({ hasText: tokenName }).last();
  await row.getByRole("button", { name: "Revoke" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("Token revoked")).toBeVisible();

  const after = await page.request.get("/api/v1/workspaces/demo/projects", { headers });
  expect(after.status()).toBe(401);
});
