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
      ["json", { outputFile: "test-results/vitest.json" }],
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
      include: ["lib/**/*.ts", "components/**/*.{ts,tsx}", "app/actions/**/*.ts", "app/api/**/route.ts"],
      exclude: ["lib/mock/**"],
      reporter: ["text-summary", "json-summary"],
      // Ratchets calibrated 2027-01-01 (measured lib lines 92.94, statements
      // 89.16, functions 91.74, branches 79.58; components lines 78.99,
      // statements 75.88, functions 71.63, branches 68.54; app/actions lines
      // 47.13, statements 47.36, functions 49.93, branches 43.31; app/api
      // lines 72.94, statements 66.69, functions 62.87, branches 61.74), set
      // about two points below measured. CI fails below these. app/ numbers
      // are first measured values (coverage-plan Phase 5, 2027-01-01).
      thresholds: {
        "lib/**/*.ts": { lines: 90, functions: 89, branches: 77, statements: 87 },
        "lib/permissions/**/*.ts": { lines: 96, branches: 88 },
        "components/**": { lines: 76, functions: 69, branches: 66, statements: 73 },
        "app/actions/**/*.ts": { lines: 44, functions: 47, branches: 40, statements: 44 },
        "app/api/**/route.ts": { lines: 70, functions: 60, branches: 59, statements: 64 },
      },
    },
  },
});
