import { expect, test } from "playwright/test";
import { deleteScaleProject, seedScaleProject } from "./fixtures";
import { signIn } from "./helpers";

test("J3: /api/health reports ok", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("K2: a restrictive CSP is served on app, auth and API routes", async ({ request }) => {
  for (const path of ["/", "/login", "/login/code", "/w/demo", "/api/health"]) {
    const response = await request.get(path);
    const csp = response.headers()["content-security-policy"];
    // Headers with dashes require bracket notation.
    expect(csp, `${path} has no CSP`).toBeTruthy();
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
  }
});

test("F9/K9: a 500-issue project stays usable on board, list, backlog and search", async ({ context, page, baseURL }) => {
  test.setTimeout(120_000);
  const key = `S${Date.now().toString().slice(-6)}`;
  await seedScaleProject(key);
  try {
    await signIn(context, baseURL ?? "http://localhost:4000");
    for (const route of [
      `/w/demo/p/${key}/board`,
      `/w/demo/p/${key}/issues`,
      `/w/demo/p/${key}/backlog`,
      "/w/demo/search?q=Scale%20issue%20499",
    ]) {
      const started = Date.now();
      const response = await page.goto(route);
      expect(response?.ok(), `${route} returned ${response?.status()}`).toBe(true);
      await page.waitForLoadState("networkidle");
      expect(Date.now() - started, `${route} was too slow`).toBeLessThan(20_000);
    }
  } finally {
    await deleteScaleProject(key);
  }
});
