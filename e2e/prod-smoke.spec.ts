import { expect, test } from "playwright/test";
import { deleteScaleProject, seedScaleProject } from "./fixtures";
import { signIn } from "./helpers";

test("J3: /api/health reports ok", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ status: "ok" });
});

test("PWA assets: manifest, service worker and offline page are served correctly", async ({ request }) => {
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.status()).toBe(200);
  const manifestBody = (await manifest.json()) as { name?: string; icons?: unknown[] };
  expect(manifestBody.name).toBeTruthy();
  expect(manifestBody.icons?.length).toBeGreaterThan(0);

  const sw = await request.get("/sw.js");
  expect(sw.status()).toBe(200);
  expect(sw.headers()["cache-control"]).toContain("no-cache");
  expect(await sw.text()).toContain("/offline.html");

  const offline = await request.get("/offline.html");
  expect(offline.status()).toBe(200);
  expect(await offline.text()).toContain("Try again");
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

test("F9/K9: a 500-ticket project stays usable on board, list, backlog and search", async ({ context, page, baseURL }) => {
  test.setTimeout(120_000);
  const key = `S${Date.now().toString().slice(-6)}`;
  await seedScaleProject(key);
  try {
    await signIn(context, baseURL ?? "http://localhost:4000");
    for (const route of [
      `/w/demo/p/${key}/board`,
      `/w/demo/p/${key}/tickets`,
      `/w/demo/p/${key}/backlog`,
      "/w/demo/search?q=Scale%20ticket%20499",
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
