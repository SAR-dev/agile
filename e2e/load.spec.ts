import { expect, test } from "playwright/test";
import { createSessions, deleteScaleProject, seedScaleProject } from "./fixtures";
import { newProjectKey } from "./helpers";

const P95_MS = Number(process.env.K9_P95_MS ?? 5000);

type Measurement = { route: string; status: number; ms: number };

function percentile(values: number[], fraction: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? 0;
}

test("K9: 50 concurrent users on board, list and search stay healthy", async ({ request }) => {
  // CI runs this against `pnpm start`; local `pnpm dev` is much slower.
  test.skip(process.env.E2E_LOAD !== "1", "set E2E_LOAD=1 against a production build to run the load probe");
  test.setTimeout(240_000);
  const key = newProjectKey("L");
  await seedScaleProject(key);
  const tokens = await createSessions("owner@example.test", 50);
  const routes = [`/w/demo/p/${key}/board`, `/w/demo/p/${key}/tickets`, "/w/demo/search?q=Scale%20ticket%20499"];

  try {
    for (const route of routes) {
      const measurements: Measurement[] = await Promise.all(
        tokens.map(async (token) => {
          const started = Date.now();
          const response = await request.get(route, { headers: { Cookie: `__Host-session=${token}` } });
          return { route, status: response.status(), ms: Date.now() - started };
        }),
      );

      const p95 = percentile(
        measurements.map((item) => item.ms),
        0.95,
      );
      const failures = measurements.filter((item) => item.status >= 500);
      console.log(`K9 ${route}: p95=${p95}ms max=${Math.max(...measurements.map((m) => m.ms))}ms 5xx=${failures.length}`);
      expect(failures, `${route} returned 5xx for ${failures.length} users`).toHaveLength(0);
      expect(measurements.every((item) => item.status === 200)).toBe(true);
      expect(p95, `${route} p95 ${p95}ms exceeded ${P95_MS}ms`).toBeLessThan(P95_MS);
    }
  } finally {
    await deleteScaleProject(key);
  }
});
