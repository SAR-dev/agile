import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  resolve: {
    alias: { "@": root, "server-only": `${root}tests/stubs/server-only.ts` },
  },
  test: {
    // Slowest-files view printed after the run (the suite takes minutes and
    // the default summary does not attribute time per file).
    reporters: [
      "default",
      {
        onTestRunEnd(testModules: readonly { relativeModuleId: string; diagnostic: () => { duration: number } }[]) {
          const rows = testModules
            .map((mod) => ({ file: mod.relativeModuleId, ms: Math.round(mod.diagnostic().duration) }))
            .filter((row) => row.ms > 0)
            .sort((a, b) => b.ms - a.ms)
            .slice(0, 15);
          if (rows.length === 0) return;
          console.log("\nSlowest test files:");
          for (const row of rows) console.log(`  ${(row.ms / 1000).toFixed(1)}s  ${row.file}`);
        },
      },
    ],
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    setupFiles: ["./tests/setup/jsdom-compat.ts"],
    globalSetup: ["./tests/global-setup.ts"],
    fileParallelism: false,
    // @excalidraw/excalidraw ships extensionless ESM imports Node cannot resolve; Vite can.
    server: { deps: { inline: [/@excalidraw\/excalidraw/] } },
    // The AI tests use a local mock provider on 127.0.0.1. JOB_SECRET is a
    // fixed test-only value so /api/jobs/* route tests can authorize calls
    // (lib/jobs/authorize.ts accepts JOB_SECRET, falling back to CRON_SECRET).
    env: { AI_ALLOW_PRIVATE_NETWORK: "1", ALLOW_MOCK_API: "1", JOB_SECRET: "test-only-job-secret-for-vitest" },
    coverage: {
      provider: "v8",
      include: ["lib/**/*.ts", "components/**/*.{ts,tsx}"],
      exclude: ["lib/mock/**"],
      reporter: ["text-summary"],
      // Ratchets: lib calibrated 2026-12-13 (measured lines 89.95,
      // statements 85.57, functions 87.8, branches 74.29); components get a
      // separate low floor (measured ~2.6% lines from the component tests)
      // so their coverage is reported and cannot silently regress to zero.
      // CI fails below these.
      thresholds: {
        "lib/**/*.ts": { lines: 84, functions: 84, branches: 72, statements: 81 },
        "lib/permissions/**/*.ts": { lines: 95, branches: 88 },
        "components/**": { lines: 51, functions: 46, branches: 47, statements: 49 },
      },
    },
  },
});
